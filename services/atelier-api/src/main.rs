use std::env;
use std::net::TcpListener;
use std::sync::Arc;

use atelier_api::http::{serve_listener, AppState};

fn main() {
    let host = env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let port = env::var("PORT").unwrap_or_else(|_| "8088".to_string());
    let addr = format!("{}:{}", host, port);

    let listener = TcpListener::bind(&addr).unwrap_or_else(|err| {
        eprintln!("failed to bind atelier-api on {}: {}", addr, err);
        std::process::exit(1);
    });

    println!("silver-cloud atelier-api listening on http://{}", addr);
    let state = Arc::new(AppState::default());
    serve_listener(listener, state);
}
