use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::thread;

use atelier_api::http::{serve_listener, AppState};

fn start_test_server() -> String {
    let listener = TcpListener::bind("127.0.0.1:0").expect("bind ephemeral port");
    let addr = listener.local_addr().expect("local addr").to_string();
    let state = Arc::new(AppState::default());
    thread::spawn(move || serve_listener(listener, state));
    addr
}

fn send_http(addr: &str, req: &str) -> String {
    let mut stream = TcpStream::connect(addr).expect("connect test server");
    stream.write_all(req.as_bytes()).expect("write request");
    let mut resp = String::new();
    stream.read_to_string(&mut resp).expect("read response");
    resp
}

#[test]
fn health_and_materials_endpoints_return_200() {
    let addr = start_test_server();

    let health = send_http(&addr, "GET /healthz HTTP/1.1\r\nHost: localhost\r\n\r\n");
    assert!(health.starts_with("HTTP/1.1 200 OK"));
    assert!(health.contains("silver-cloud-atelier-api"));

    let materials = send_http(&addr, "GET /api/v1/materials HTTP/1.1\r\nHost: localhost\r\n\r\n");
    assert!(materials.starts_with("HTTP/1.1 200 OK"));
    assert!(materials.contains("PT950"));
    assert!(materials.contains("Ceylon Sapphire"));
}

#[test]
fn valuation_and_commission_lifecycle() {
    let addr = start_test_server();

    let val_body = r#"{"piece_type":"ring","metal":"platinum","gemstone":"diamond","carat_weight":2.1,"clarity":"VVS1","pave_halo":true,"engraving":"Moonlight","delivery_tier":"priority_vault"}"#;
    let val_req = format!(
        "POST /api/v1/valuations HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
        val_body.len(),
        val_body
    );
    let val_resp = send_http(&addr, &val_req);
    assert!(val_resp.starts_with("HTTP/1.1 200 OK"));
    assert!(val_resp.contains("SC-PT950-VVS1-210"));
    assert!(val_resp.contains("\"pave_halo_usd\":890"));

    let comm_body = r#"{"client_name":"Clara Vance","client_email":"clara@example.com","piece_type":"necklace","metal":"champagne","gemstone":"sapphire","carat_weight":1.8,"clarity":"FL","pave_halo":false,"delivery_tier":"white_glove_courier"}"#;
    let comm_req = format!(
        "POST /api/v1/commissions HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
        comm_body.len(),
        comm_body
    );
    let comm_resp = send_http(&addr, &comm_req);
    assert!(comm_resp.starts_with("HTTP/1.1 201 Created"));
    assert!(comm_resp.contains("SC-2026-0001"));

    let list_resp = send_http(&addr, "GET /api/v1/commissions HTTP/1.1\r\nHost: localhost\r\n\r\n");
    assert!(list_resp.starts_with("HTTP/1.1 200 OK"));
    assert!(list_resp.contains("\"count\":1"));
}

#[test]
fn catalog_filtering_and_validation_errors() {
    let addr = start_test_server();

    let filtered = send_http(
        &addr,
        "GET /api/v1/catalog?metal=platinum&gem=diamond HTTP/1.1\r\nHost: localhost\r\n\r\n",
    );
    assert!(filtered.starts_with("HTTP/1.1 200 OK"));
    assert!(filtered.contains("lunaria-solitaire"));
    assert!(!filtered.contains("crescent-whisper-ring"));

    let bad_body = r#"{"piece_type":"ring","metal":"platinum","gemstone":"diamond","carat_weight":99.0}"#;
    let bad_req = format!(
        "POST /api/v1/valuations HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
        bad_body.len(),
        bad_body
    );
    let bad_resp = send_http(&addr, &bad_req);
    assert!(bad_resp.starts_with("HTTP/1.1 400 Bad Request"));
}
