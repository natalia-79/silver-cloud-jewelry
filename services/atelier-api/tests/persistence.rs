use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};

use atelier_api::http::{serve_listener, AppState};
use atelier_api::repository::{
    CommissionRepository, InMemoryCommissionRepository, PostgresCommissionRepository,
};
use postgres::{Client, NoTls};

static NEXT: AtomicUsize = AtomicUsize::new(0);

const BODY: &str = r#"{"client_name":"Clara Vance","client_email":"clara@example.com","piece_type":"ring","metal":"platinum","gemstone":"moonstone","carat_weight":1.2345,"clarity":"VVS1","pave_halo":true,"engraving":"  Lune d'argent  ","delivery_tier":"priority_vault"}"#;

struct PgDb {
    url: String,
    admin: Mutex<Client>,
}

impl PgDb {
    fn new(initialize: bool) -> Option<Self> {
        let admin_url = match std::env::var("ATELIER_TEST_DATABASE_URL") {
            Ok(url) if !url.is_empty() => url,
            _ => {
                assert!(
                    std::env::var("ATELIER_REQUIRE_POSTGRES_TESTS").as_deref() != Ok("1"),
                    "ATELIER_TEST_DATABASE_URL is required"
                );
                eprintln!("skipping PostgreSQL test: ATELIER_TEST_DATABASE_URL is not set");
                return None;
            }
        };
        let mut admin = Client::connect(&admin_url, NoTls).expect("connect to test database");
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let name = format!(
            "atelier_test_{}_{}_{}",
            std::process::id(),
            nonce,
            NEXT.fetch_add(1, Ordering::SeqCst)
        );
        admin
            .batch_execute(&format!("CREATE DATABASE {}", name))
            .expect("create isolated test database");

        // The test connection is a postgres:// URL with an optional query string.
        let (prefix, query) = match admin_url.split_once('?') {
            Some((p, q)) => (p, format!("?{}", q)),
            None => (admin_url.as_str(), String::new()),
        };
        let slash = prefix.rfind('/').expect("test URL must include a database");
        let url = format!("{}/{}{}", &prefix[..slash], name, query);
        let db = Self {
            url,
            admin: Mutex::new(admin),
        };
        if initialize {
            db.sql(include_str!("../../../db/migrations/001_atelier_schema.sql"));
        }
        Some(db)
    }

    fn client(&self) -> Client {
        Client::connect(&self.url, NoTls).expect("connect to isolated database")
    }

    fn sql(&self, sql: &str) {
        self.client().batch_execute(sql).expect("execute test SQL");
    }

    fn repo(&self) -> Arc<PostgresCommissionRepository> {
        Arc::new(
            PostgresCommissionRepository::connect(&self.url, None, None, true)
                .expect("initialize repository"),
        )
    }

    fn count(&self) -> i64 {
        self.client()
            .query_one("SELECT COUNT(*) FROM bespoke_commissions", &[])
            .unwrap()
            .get(0)
    }
}

impl Drop for PgDb {
    fn drop(&mut self) {
        let name = self
            .url
            .split('?')
            .next()
            .unwrap()
            .rsplit('/')
            .next()
            .unwrap();
        let _ = self
            .admin
            .get_mut()
            .unwrap_or_else(|e| e.into_inner())
            .batch_execute(&format!("DROP DATABASE IF EXISTS {} WITH (FORCE)", name));
    }
}

struct Server {
    addr: String,
}

impl Server {
    fn new(repo: Arc<dyn CommissionRepository>) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap().to_string();
        let state = Arc::new(AppState::new(repo));
        thread::spawn(move || serve_listener(listener, state));
        Self { addr }
    }

    fn request(&self, method: &str, path: &str, body: &str, headers: &str) -> (u16, String) {
        let mut stream = TcpStream::connect(&self.addr).unwrap();
        let req = format!(
            "{} {} HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\n{}\r\n{}",
            method,
            path,
            body.len(),
            headers,
            body
        );
        stream.write_all(req.as_bytes()).unwrap();
        let mut response = String::new();
        stream.read_to_string(&mut response).unwrap();
        let status = response
            .split_whitespace()
            .nth(1)
            .unwrap()
            .parse()
            .unwrap();
        let body = response.split_once("\r\n\r\n").unwrap().1.to_string();
        (status, body)
    }

    fn post(&self, body: &str, key: Option<&str>) -> (u16, String) {
        let header = key
            .map(|k| format!("Idempotency-Key: {}\r\n", k))
            .unwrap_or_default();
        self.request("POST", "/api/v1/commissions", body, &header)
    }

    fn get(&self, path: &str) -> (u16, String) {
        self.request("GET", path, "", "")
    }
}

fn assert_idempotent_http(server: &Server) {
    let (status, first) = server.post(BODY, Some("order-001"));
    assert_eq!(status, 201, "{}", first);
    assert!(first.contains("\"reference\":\"SC-2026-0001\""));
    assert_eq!(server.post(BODY, Some("order-001")), (201, first.clone()));

    let changed = BODY.replace("Clara Vance", "Clara Stone");
    assert_eq!(server.post(&changed, Some("order-001")).0, 409);

    assert_eq!(
        server.get("/api/v1/commissions/SC-2026-0001"),
        (200, first.clone())
    );
    assert_eq!(server.get("/api/v1/commissions/SC-2026-9999").0, 404);
    assert_eq!(server.get("/api/v1/commissions/").0, 404);

    assert_eq!(server.post(BODY, Some("")).0, 400);
    assert_eq!(server.post(BODY, Some("bad key")).0, 400);
    assert_eq!(
        server
            .request(
                "POST",
                "/api/v1/commissions",
                BODY,
                "Idempotency-Key: a\r\nIdempotency-Key: b\r\n"
            )
            .0,
        400
    );

    let long_name = BODY.replace("Clara Vance", &"a".repeat(121));
    assert_eq!(server.post(&long_name, None).0, 400);
    let nul = BODY.replace("Clara Vance", "Clara\u{0000}Vance");
    assert_eq!(server.post(&nul, None).0, 400);
    assert_eq!(server.post("{}", None).0, 400);

    let (status, list) = server.get("/api/v1/commissions");
    assert_eq!(status, 200);
    assert_eq!(list, format!("{{\"count\":1,\"commissions\":[{}]}}", first));

    // Requests without a key remain independent, matching the existing API.
    let (status, second) = server.post(BODY, None);
    assert_eq!(status, 201);
    assert!(second.contains("\"reference\":\"SC-2026-0002\""));
    assert_eq!(server.get("/readyz").0, 200);
}

#[test]
fn memory_repository_supports_lookup_and_idempotent_requests() {
    let server = Server::new(Arc::new(InMemoryCommissionRepository::default()));
    assert_idempotent_http(&server);
}

#[test]
fn postgres_persists_exact_commissions_across_restarts() {
    let Some(db) = PgDb::new(true) else { return };
    let repo = db.repo();
    let server = Server::new(repo.clone());
    assert_idempotent_http(&server);
    let before = repo.list().unwrap();
    assert_eq!(before.len(), 2);
    assert_eq!(before[0].carat_weight, 1.2345);
    assert_eq!(before[0].engraving.as_deref(), Some("  Lune d'argent  "));

    let restarted = db.repo();
    let after = restarted.list().unwrap();
    assert_eq!(
        format!("{:?}", before[0]),
        format!("{:?}", after[0])
    );
    assert_eq!(
        format!("{:?}", before[1]),
        format!("{:?}", after[1])
    );

    let restarted_server = Server::new(restarted.clone());
    let (status, original) = server.get("/api/v1/commissions/SC-2026-0001");
    assert_eq!(status, 200);
    assert_eq!(
        restarted_server.post(BODY, Some("order-001")),
        (201, original)
    );

    let row = db
        .client()
        .query_one(
            "SELECT engraving::TEXT, status::TEXT, estimated_weight_grams > 0 FROM bespoke_commissions WHERE reference = 'SC-2026-0001'",
            &[],
        )
        .unwrap();
    assert_eq!(row.get::<_, String>(0), "Lune d'argent");
    assert_eq!(row.get::<_, String>(1), "quoted");
    assert!(row.get::<_, bool>(2));

    let plain = r#"{"client_name":"Rémy O'Neill","client_email":"remy@example.com","piece_type":"necklace","metal":"sterling","gemstone":"pearl","carat_weight":0.25}"#;
    let (status, response) = restarted_server.post(plain, None);
    assert_eq!(status, 201, "{}", response);
    let saved = restarted.get("SC-2026-0003").unwrap().unwrap();
    assert_eq!(saved.client_name, "Rémy O'Neill");
    assert_eq!(saved.engraving, None);
    assert_eq!(
        restarted_server.get("/api/v1/commissions/SC-2026-0001'--").0,
        404
    );
}

#[test]
fn postgres_serializes_concurrent_replicas_and_duplicate_retries() {
    let Some(db) = PgDb::new(true) else { return };
    let a = Arc::new(Server::new(db.repo()));
    let b = Arc::new(Server::new(db.repo()));

    let mut workers = Vec::new();
    for i in 0..12 {
        let server = if i % 2 == 0 { a.clone() } else { b.clone() };
        workers.push(thread::spawn(move || {
            let key = if i < 6 {
                "shared-request".to_string()
            } else {
                format!("unique-{}", i)
            };
            server.post(BODY, Some(&key))
        }));
    }
    let results: Vec<_> = workers.into_iter().map(|w| w.join().unwrap()).collect();
    for result in &results {
        assert_eq!(result.0, 201, "{}", result.1);
    }
    for result in &results[..6] {
        assert_eq!(result, &results[0]);
    }
    let unique: std::collections::HashSet<_> = results.iter().map(|r| &r.1).collect();
    assert_eq!(unique.len(), 7);
    assert_eq!(db.count(), 7);
}

#[test]
fn postgres_migration_preserves_legacy_rows_and_is_repeatable() {
    let Some(db) = PgDb::new(true) else { return };
    assert!(PostgresCommissionRepository::connect(&db.url, None, None, false).is_err());
    db.sql(include_str!("../../../db/seeds/001_silver_cloud_seed.sql"));
    db.sql(
        "INSERT INTO bespoke_commissions
         (reference, client_name, client_email, piece_type, metal_id, gemstone_id,
          carat_weight, clarity_grade, pave_halo, engraving, delivery_tier,
          estimated_weight_grams, lead_time_weeks, total_usd)
         VALUES ('SC-2026-0010','Legacy Client','legacy@example.com','ring','platinum',
                 'diamond',1.50,'FL',false,'Forever','standard_armored',7.1,4,6000)",
    );
    let repo = db.repo();
    let server = Server::new(repo.clone());
    let (status, response) = server.post(BODY, None);
    assert_eq!(status, 201, "{}", response);
    assert!(response.contains("SC-2026-0011"));

    db.sql(include_str!(
        "../../../db/migrations/008_commission_persistence.sql"
    ));
    let legacy = repo.get("SC-2026-0010").unwrap().unwrap();
    assert_eq!(legacy.client_name, "Legacy Client");
    assert_eq!(legacy.engraving.as_deref(), Some("Forever"));
    assert_eq!(legacy.hallmark_preview, "SC-PT950-FL-150");
    assert!(repo.get("SC-2026-0011").unwrap().is_some());

    // Avoid identifiers already used by other atelier services.
    db.sql("CREATE TABLE provenance_certificates (serial TEXT); INSERT INTO provenance_certificates VALUES ('SC-2026-0020');");
    db.sql("CREATE TABLE aftercare_registered_pieces (certificate_serial TEXT); INSERT INTO aftercare_registered_pieces VALUES ('SC-2026-0030');");
    let (status, response) = server.post(BODY, None);
    assert_eq!(status, 201, "{}", response);
    assert!(response.contains("SC-2026-0031"));

    let manual = PostgresCommissionRepository::connect(&db.url, None, None, false).unwrap();
    assert_eq!(manual.list().unwrap().len(), 3);
}

#[test]
fn postgres_outages_return_503_and_recover_without_partial_writes() {
    let Some(db) = PgDb::new(true) else { return };
    let repo = db.repo();
    let server = Server::new(repo.clone());
    assert_eq!(server.post(BODY, Some("initial")).0, 201);

    db.sql(
        "CREATE FUNCTION reject_test_commission() RETURNS TRIGGER AS $$
         BEGIN RAISE EXCEPTION 'test write failure'; END;
         $$ LANGUAGE plpgsql;
         CREATE TRIGGER reject_test_commission BEFORE INSERT ON bespoke_commissions
         FOR EACH ROW EXECUTE FUNCTION reject_test_commission();",
    );
    let (status, response) = server.post(BODY, Some("retry-me"));
    assert_eq!(status, 503);
    assert!(!response.contains("test write failure"));
    assert_eq!(db.count(), 1);

    db.sql("DROP TRIGGER reject_test_commission ON bespoke_commissions;");
    let (status, response) = server.post(BODY, Some("retry-me"));
    assert_eq!(status, 201, "{}", response);
    assert!(response.contains("SC-2026-0002"));

    let terminate = || {
        let name: String = db
            .client()
            .query_one("SELECT current_database()::TEXT", &[])
            .unwrap()
            .get(0);
        db.admin
            .lock()
            .unwrap()
            .execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                 WHERE datname = $1 AND application_name = 'silver-cloud-atelier-api'",
                &[&name],
            )
            .unwrap();
    };
    terminate();
    assert_eq!(server.get("/readyz").0, 200);
    assert_eq!(repo.list().unwrap().len(), 2);

    db.sql("UPDATE atelier_persistence_migrations SET version = 0 WHERE version = 8;");
    assert_eq!(server.get("/readyz").0, 503);
    assert_eq!(server.get("/healthz").0, 200);
    assert_eq!(server.get("/api/v1/materials").0, 200);
    db.sql("UPDATE atelier_persistence_migrations SET version = 8 WHERE version = 0;");
    assert_eq!(server.get("/readyz").0, 200);
    assert_eq!(repo.list().unwrap().len(), 2);
}

#[test]
fn invalid_storage_configuration_is_rejected_without_exposing_credentials() {
    assert!(PostgresCommissionRepository::connect(
        "postgres://user:secret-password@[invalid/db",
        None,
        None,
        false
    )
    .err()
    .is_some());

    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    drop(listener);
    let url = format!(
        "postgresql://atelier:secret-password@127.0.0.1:{}/silver_cloud",
        port
    );
    let err = PostgresCommissionRepository::connect(&url, None, None, true)
        .err()
        .unwrap();
    assert!(!err.contains("secret-password"));

    assert!(PostgresCommissionRepository::connect(
        &url,
        None,
        Some("/nonexistent/ca.pem"),
        false
    )
    .is_err());
    assert!(PostgresCommissionRepository::connect(
        &(url + "?sslmode=require"),
        None,
        Some("/nonexistent/ca.pem"),
        false
    )
    .is_err());

    let initial = PgDb::new(false);
    if let Some(db) = initial {
        assert!(PostgresCommissionRepository::connect(&db.url, None, None, true).is_err());
    }
}
