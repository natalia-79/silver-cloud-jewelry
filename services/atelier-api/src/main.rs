use std::env;
use std::net::TcpListener;
use std::sync::Arc;

use atelier_api::http::{serve_listener, AppState};
use atelier_api::repository::repository_from_env;

fn main() {
    let host = env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string());
    let port = env::var("PORT").unwrap_or_else(|_| "8088".to_string());
    let addr = format!("{}:{}", host, port);

    let (repository, storage) = repository_from_env().unwrap_or_else(|err| {
        eprintln!("failed to initialize atelier-api storage: {}", err);
        std::process::exit(1);
    });

    let listener = TcpListener::bind(&addr).unwrap_or_else(|err| {
        eprintln!("failed to bind atelier-api on {}: {}", addr, err);
        std::process::exit(1);
    });

    println!("silver-cloud atelier-api listening on http://{} (storage: {})", addr, storage);
    let state = Arc::new(AppState::new(repository));
    serve_listener(listener, state);
}
