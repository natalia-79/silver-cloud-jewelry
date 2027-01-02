use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use postgres::config::SslMode;
use postgres::{Client, Config, NoTls, Row};

use crate::http::CommissionRecord;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StoreError {
    IdempotencyConflict,
    Unavailable,
}

#[derive(Debug, Clone)]
pub struct NewCommission {
    pub record: CommissionRecord,
    pub estimated_weight_grams: f64,
}

#[derive(Debug, Clone)]
pub struct StoredCommission {
    pub record: CommissionRecord,
    pub replayed: bool,
}

pub trait CommissionRepository: Send + Sync {
    /// Saves a commission and assigns its reference. Repeating an idempotency key
    /// with the same request returns the previously saved commission.
    fn create(
        &self,
        commission: NewCommission,
        idempotency_key: Option<&str>,
    ) -> Result<StoredCommission, StoreError>;
    fn list(&self) -> Result<Vec<CommissionRecord>, StoreError>;
    fn get(&self, reference: &str) -> Result<Option<CommissionRecord>, StoreError>;
    fn check(&self) -> Result<(), StoreError>;
}

/// Request identity excludes generated values and prices, so retrying a saved
/// request returns the original quote even if the valuation rules have changed.
fn fingerprint(c: &NewCommission) -> String {
    let r = &c.record;
    let values = [
        Some(r.client_name.clone()),
        Some(r.client_email.clone()),
        Some(r.piece_type.clone()),
        Some(r.metal.clone()),
        Some(r.gemstone.clone()),
        Some(r.carat_weight.to_string()),
        Some(r.clarity.clone()),
        Some(r.pave_halo.to_string()),
        r.engraving.clone(),
        Some(r.delivery_tier.clone()),
    ];
    let mut out = String::new();
    for value in values {
        match value {
            Some(v) => out.push_str(&format!("{}:{}", v.len(), v)),
            None => out.push_str("-1:"),
        }
    }
    out
}

#[derive(Default)]
struct MemoryData {
    records: Vec<CommissionRecord>,
    keys: HashMap<String, (String, usize)>,
}

#[derive(Default)]
pub struct InMemoryCommissionRepository {
    data: Mutex<MemoryData>,
}

impl CommissionRepository for InMemoryCommissionRepository {
    fn create(
        &self,
        mut commission: NewCommission,
        idempotency_key: Option<&str>,
    ) -> Result<StoredCommission, StoreError> {
        let mut data = self.data.lock().map_err(|_| StoreError::Unavailable)?;
        let fp = idempotency_key.map(|_| fingerprint(&commission));
        if let (Some(key), Some(fp)) = (idempotency_key, fp.as_ref()) {
            if let Some((previous, index)) = data.keys.get(key) {
                if previous != fp {
                    return Err(StoreError::IdempotencyConflict);
                }
                return Ok(StoredCommission {
                    record: data.records[*index].clone(),
                    replayed: true,
                });
            }
        }
        commission.record.reference = format!("SC-2026-{:04}", data.records.len() + 1);
        let index = data.records.len();
        data.records.push(commission.record.clone());
        if let (Some(key), Some(fp)) = (idempotency_key, fp) {
            data.keys.insert(key.to_string(), (fp, index));
        }
        Ok(StoredCommission {
            record: commission.record,
            replayed: false,
        })
    }

    fn list(&self) -> Result<Vec<CommissionRecord>, StoreError> {
        Ok(self
            .data
            .lock()
            .map_err(|_| StoreError::Unavailable)?
            .records
            .clone())
    }

    fn get(&self, reference: &str) -> Result<Option<CommissionRecord>, StoreError> {
        Ok(self
            .data
            .lock()
            .map_err(|_| StoreError::Unavailable)?
            .records
            .iter()
            .find(|r| r.reference == reference)
            .cloned())
    }

    fn check(&self) -> Result<(), StoreError> {
        self.data
            .lock()
            .map(|_| ())
            .map_err(|_| StoreError::Unavailable)
    }
}

const MIGRATION: &str = include_str!("../../../db/migrations/008_commission_persistence.sql");

const SELECT_COMMISSION: &str = "
    SELECT c.reference::TEXT, c.client_name::TEXT, c.client_email::TEXT,
           c.piece_type::TEXT, c.metal_id::TEXT, c.gemstone_id::TEXT,
           COALESCE(c.carat_weight_exact, c.carat_weight::DOUBLE PRECISION),
           c.clarity_grade::TEXT, c.pave_halo,
           CASE WHEN c.api_registered THEN c.original_engraving ELSE c.engraving::TEXT END,
           c.delivery_tier::TEXT, c.total_usd::BIGINT, c.lead_time_weeks::INTEGER,
           COALESCE(c.hallmark_preview,
                    'SC-' || m.hallmark_code || '-' || c.clarity_grade || '-' ||
                    lpad((c.carat_weight * 100)::INTEGER::TEXT, 3, '0')),
           FLOOR(EXTRACT(EPOCH FROM c.created_at))::BIGINT
      FROM bespoke_commissions c
      JOIN metals m ON m.id = c.metal_id";

fn row_record(row: &Row) -> Result<CommissionRecord, StoreError> {
    let read = || -> Result<CommissionRecord, postgres::Error> {
        let total: i64 = row.try_get(11)?;
        let lead: i32 = row.try_get(12)?;
        let created: i64 = row.try_get(14)?;
        Ok(CommissionRecord {
            reference: row.try_get(0)?,
            client_name: row.try_get(1)?,
            client_email: row.try_get(2)?,
            piece_type: row.try_get(3)?,
            metal: row.try_get(4)?,
            gemstone: row.try_get(5)?,
            carat_weight: row.try_get(6)?,
            clarity: row.try_get(7)?,
            pave_halo: row.try_get(8)?,
            engraving: row.try_get(9)?,
            delivery_tier: row.try_get(10)?,
            total_usd: total as u64,
            lead_time_weeks: lead.clamp(0, u8::MAX as i32) as u8,
            hallmark_preview: row.try_get(13)?,
            created_epoch_secs: created.max(0) as u64,
        })
    };
    read().map_err(db_error)
}

fn db_error(err: postgres::Error) -> StoreError {
    // Database detail messages can contain client data; log only the SQL state.
    match err.code() {
        Some(code) => eprintln!("atelier-api PostgreSQL error (SQLSTATE {})", code.code()),
        None => eprintln!("atelier-api PostgreSQL connection or protocol error"),
    }
    StoreError::Unavailable
}

pub struct PostgresCommissionRepository {
    config: Config,
    tls: Option<tokio_postgres_rustls::MakeRustlsConnect>,
    client: Mutex<Option<Client>>,
    auto_migrate: bool,
}

impl PostgresCommissionRepository {
    pub fn connect(
        connection: &str,
        password: Option<&str>,
        ca_file: Option<&str>,
        auto_migrate: bool,
    ) -> Result<Self, String> {
        let mut config: Config = connection
            .parse()
            .map_err(|_| "invalid ATELIER_DATABASE_URL".to_string())?;
        if config.get_hosts().is_empty() && config.get_hostaddrs().is_empty() {
            return Err("ATELIER_DATABASE_URL must specify a host".to_string());
        }
        if let Some(password) = password {
            config.password(password);
        }
        if config.get_connect_timeout().is_none() {
            config.connect_timeout(Duration::from_secs(5));
        }
        config.application_name("silver-cloud-atelier-api");
        config.keepalives(true);
        config.keepalives_idle(Duration::from_secs(30));
        config.tcp_user_timeout(Duration::from_secs(10));

        let existing = config.get_options().unwrap_or("").to_string();
        let options = format!(
            "{} -c statement_timeout=8000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=10000",
            existing
        );
        config.options(options.trim());

        let tls = match config.get_ssl_mode() {
            SslMode::Require => {
                let mut roots = rustls::RootCertStore::empty();
                if let Some(path) = ca_file {
                    use rustls::pki_types::{pem::PemObject, CertificateDer};
                    let bytes = std::fs::read(path)
                        .map_err(|_| "cannot read ATELIER_DB_CA_FILE".to_string())?;
                    for cert in CertificateDer::pem_slice_iter(&bytes) {
                        let cert = cert.map_err(|_| "invalid ATELIER_DB_CA_FILE".to_string())?;
                        roots
                            .add(cert)
                            .map_err(|_| "invalid certificate in ATELIER_DB_CA_FILE".to_string())?;
                    }
                    if roots.is_empty() {
                        return Err("ATELIER_DB_CA_FILE contains no certificates".to_string());
                    }
                } else {
                    roots.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
                }
                // ring is also the cryptographic backend used by the PostgreSQL TLS adapter.
                #[allow(deprecated)]
                let provider = Arc::new(rustls::crypto::ring::default_provider());
                let tls_config = rustls::ClientConfig::builder_with_provider(provider)
                    .with_safe_default_protocol_versions()
                    .map_err(|_| "cannot initialize PostgreSQL TLS".to_string())?
                    .with_root_certificates(roots)
                    .with_no_client_auth();
                Some(tokio_postgres_rustls::MakeRustlsConnect::new(tls_config))
            }
            _ => {
                if ca_file.is_some() {
                    return Err(
                        "ATELIER_DB_CA_FILE requires sslmode=require in ATELIER_DATABASE_URL"
                            .to_string(),
                    );
                }
                config.ssl_mode(SslMode::Disable);
                None
            }
        };

        let repo = Self {
            config,
            tls,
            client: Mutex::new(None),
            auto_migrate,
        };
        repo.check().map_err(|_| {
            "cannot initialize PostgreSQL commission storage; check database connectivity and migrations 001 and 008"
                .to_string()
        })?;
        Ok(repo)
    }

    fn open(&self) -> Result<Client, StoreError> {
        let mut client = match &self.tls {
            Some(tls) => self.config.connect(tls.clone()),
            None => self.config.connect(NoTls),
        }
        .map_err(db_error)?;

        if self.auto_migrate {
            let mut tx = client.transaction().map_err(db_error)?;
            tx.execute("SELECT pg_advisory_xact_lock(736108)", &[])
                .map_err(db_error)?;
            let row = tx
                .query_one(
                    "SELECT to_regclass('atelier_persistence_migrations') IS NOT NULL",
                    &[],
                )
                .map_err(db_error)?;
            let exists: bool = row.try_get(0).map_err(db_error)?;
            let applied = if exists {
                tx.query_opt(
                    "SELECT version FROM atelier_persistence_migrations WHERE version = 8",
                    &[],
                )
                .map_err(db_error)?
                .is_some()
            } else {
                false
            };
            if !applied {
                // The surrounding transaction owns the migration; remove the standalone transaction delimiters.
                let body: String = MIGRATION
                    .lines()
                    .filter(|line| *line != "BEGIN;" && *line != "COMMIT;")
                    .collect::<Vec<_>>()
                    .join("\n");
                tx.batch_execute(&body).map_err(db_error)?;
            }
            tx.commit().map_err(db_error)?;
        }
        check_schema(&mut client)?;
        Ok(client)
    }

    fn with_client<T>(
        &self,
        f: impl FnOnce(&mut Client) -> Result<T, StoreError>,
    ) -> Result<T, StoreError> {
        let mut guard = self.client.lock().map_err(|_| StoreError::Unavailable)?;
        if guard.as_ref().map(|c| c.is_closed()).unwrap_or(true) {
            *guard = None;
            *guard = Some(self.open()?);
        } else {
            // Detect an idle connection lost during a database restart before starting a write.
            let alive = guard
                .as_mut()
                .expect("connection initialized")
                .batch_execute("SELECT 1")
                .is_ok();
            if !alive {
                *guard = None;
                *guard = Some(self.open()?);
            }
        }
        let result = f(guard.as_mut().expect("connection initialized"));
        if matches!(result, Err(StoreError::Unavailable)) {
            // Never replay a write here: the server may have committed before the connection failed.
            *guard = None;
        }
        result
    }
}

fn check_schema(client: &mut Client) -> Result<(), StoreError> {
    let row = client
        .query_one(
            "SELECT EXISTS (SELECT 1 FROM atelier_persistence_migrations WHERE version = 8)",
            &[],
        )
        .map_err(db_error)?;
    let ready: bool = row.try_get(0).map_err(db_error)?;
    if ready {
        client
            .batch_execute(&format!(
                "{}; SELECT last_value FROM atelier_commission_reference_counter LIMIT 1;",
                "SELECT hallmark_preview, carat_weight_exact, original_engraving, api_registered, idempotency_key, request_fingerprint FROM bespoke_commissions LIMIT 0"
            ))
            .map_err(db_error)?;
        Ok(())
    } else {
        Err(StoreError::Unavailable)
    }
}

impl CommissionRepository for PostgresCommissionRepository {
    fn create(
        &self,
        mut c: NewCommission,
        idempotency_key: Option<&str>,
    ) -> Result<StoredCommission, StoreError> {
        self.with_client(|client| {
            let mut tx = client.transaction().map_err(db_error)?;
            // Serialize writers across replicas for idempotency checks and reference allocation.
            tx.execute("SELECT pg_advisory_xact_lock(736108)", &[])
                .map_err(db_error)?;
            let fp = idempotency_key.map(|_| fingerprint(&c));

            if let Some(key) = idempotency_key {
                let previous = tx
                    .query_opt(
                        "SELECT reference::TEXT, request_fingerprint FROM bespoke_commissions WHERE idempotency_key = $1",
                        &[&key],
                    )
                    .map_err(db_error)?;
                if let Some(previous) = previous {
                    let reference: String = previous.try_get(0).map_err(db_error)?;
                    let saved: String = previous.try_get(1).map_err(db_error)?;
                    if Some(&saved) != fp.as_ref() {
                        return Err(StoreError::IdempotencyConflict);
                    }
                    let row = tx
                        .query_one(
                            &format!("{} WHERE c.reference = $1", SELECT_COMMISSION),
                            &[&reference],
                        )
                        .map_err(db_error)?;
                    let record = row_record(&row)?;
                    tx.commit().map_err(db_error)?;
                    return Ok(StoredCommission {
                        record,
                        replayed: true,
                    });
                }
            }

            let reference: String = tx
                .query_one("SELECT atelier_allocate_commission_reference()::TEXT", &[])
                .map_err(db_error)?
                .try_get(0)
                .map_err(db_error)?;
            c.record.reference = reference;
            let r = &c.record;
            let total = i32::try_from(r.total_usd).map_err(|_| StoreError::Unavailable)?;
            let lead = i16::from(r.lead_time_weeks);
            let created = r.created_epoch_secs as f64;
            let engraving = r.engraving.as_deref().map(str::trim);

            tx.execute(
                "INSERT INTO bespoke_commissions (
                    reference, client_name, client_email, piece_type, metal_id, gemstone_id,
                    carat_weight, clarity_grade, pave_halo, engraving, delivery_tier,
                    estimated_weight_grams, lead_time_weeks, total_usd, created_at,
                    hallmark_preview, carat_weight_exact, original_engraving, api_registered,
                    idempotency_key, request_fingerprint
                 ) VALUES (
                    $1, $2, $3, $4, $5, $6,
                    $7::FLOAT8::NUMERIC, $8, $9, $10, $11,
                    $12::FLOAT8::NUMERIC, $13, $14, to_timestamp($15::FLOAT8),
                    $16, $7, $17, TRUE, $18, $19
                 )",
                &[
                    &r.reference,
                    &r.client_name,
                    &r.client_email,
                    &r.piece_type,
                    &r.metal,
                    &r.gemstone,
                    &r.carat_weight,
                    &r.clarity,
                    &r.pave_halo,
                    &engraving,
                    &r.delivery_tier,
                    &c.estimated_weight_grams,
                    &lead,
                    &total,
                    &created,
                    &r.hallmark_preview,
                    &r.engraving,
                    &idempotency_key,
                    &fp,
                ],
            )
            .map_err(db_error)?;
            tx.commit().map_err(db_error)?;
            Ok(StoredCommission {
                record: c.record,
                replayed: false,
            })
        })
    }

    fn list(&self) -> Result<Vec<CommissionRecord>, StoreError> {
        self.with_client(|client| {
            let rows = client
                .query(&format!("{} ORDER BY c.id", SELECT_COMMISSION), &[])
                .map_err(db_error)?;
            rows.iter().map(row_record).collect()
        })
    }

    fn get(&self, reference: &str) -> Result<Option<CommissionRecord>, StoreError> {
        self.with_client(|client| {
            let row = client
                .query_opt(
                    &format!("{} WHERE c.reference = $1", SELECT_COMMISSION),
                    &[&reference],
                )
                .map_err(db_error)?;
            row.as_ref().map(row_record).transpose()
        })
    }

    fn check(&self) -> Result<(), StoreError> {
        self.with_client(check_schema)
    }
}

fn env_value(name: &str) -> Result<Option<String>, String> {
    match std::env::var(name) {
        Ok(value) if value.trim().is_empty() => Ok(None),
        Ok(value) => Ok(Some(value)),
        Err(std::env::VarError::NotPresent) => Ok(None),
        Err(std::env::VarError::NotUnicode(_)) => Err(format!("{} must be valid Unicode", name)),
    }
}

/// Builds persistent storage when configured. In-memory storage is used only
/// when PostgreSQL has not been configured or memory mode is explicitly selected.
pub fn repository_from_env() -> Result<(Arc<dyn CommissionRepository>, &'static str), String> {
    let mode = env_value("ATELIER_DB")?;
    let url = env_value("ATELIER_DATABASE_URL")?;
    let mode = match mode.as_deref().map(|m| m.trim().to_ascii_lowercase()) {
        Some(m) => m,
        None if url.is_some() => "postgres".to_string(),
        None => "memory".to_string(),
    };
    match mode.as_str() {
        "memory" => Ok((Arc::new(InMemoryCommissionRepository::default()), "memory")),
        "postgres" => {
            let url = url.ok_or_else(|| {
                "ATELIER_DB=postgres requires ATELIER_DATABASE_URL".to_string()
            })?;
            let password = match std::env::var("ATELIER_DB_PASSWORD") {
                Ok(p) => Some(p),
                Err(std::env::VarError::NotPresent) => None,
                Err(_) => return Err("ATELIER_DB_PASSWORD must be valid Unicode".to_string()),
            };
            let ca = env_value("ATELIER_DB_CA_FILE")?;
            let auto_migrate = match env_value("ATELIER_DB_AUTO_MIGRATE")?
                .as_deref()
                .map(str::trim)
            {
                None | Some("true") => true,
                Some("false") => false,
                _ => return Err("ATELIER_DB_AUTO_MIGRATE must be true or false".to_string()),
            };
            let repo = PostgresCommissionRepository::connect(
                url.trim(),
                password.as_deref(),
                ca.as_deref(),
                auto_migrate,
            )?;
            Ok((Arc::new(repo), "postgres"))
        }
        _ => Err("ATELIER_DB must be either postgres or memory".to_string()),
    }
}
