use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::catalog::signature_catalog;
use crate::domain::{
    calculate_valuation, ClarityGrade, DeliveryTier, Gemstone, Metal, PieceType,
    ValuationBreakdown, ValuationRequest,
};
use crate::json::{escape_json, parse_flat_object, JsonValue};

#[derive(Debug, Clone)]
pub struct CommissionRecord {
    pub reference: String,
    pub client_name: String,
    pub client_email: String,
    pub piece_type: String,
    pub metal: String,
    pub gemstone: String,
    pub carat_weight: f64,
    pub clarity: String,
    pub pave_halo: bool,
    pub engraving: Option<String>,
    pub delivery_tier: String,
    pub total_usd: u64,
    pub lead_time_weeks: u8,
    pub hallmark_preview: String,
    pub created_epoch_secs: u64,
}

#[derive(Default)]
pub struct AppState {
    pub commissions: Mutex<Vec<CommissionRecord>>,
}

pub fn serve_listener(listener: TcpListener, state: Arc<AppState>) {
    for stream in listener.incoming().flatten() {
        let state = Arc::clone(&state);
        thread::spawn(move || {
            let _ = handle_connection(stream, &state);
        });
    }
}

pub fn handle_connection(mut stream: TcpStream, state: &AppState) -> std::io::Result<()> {
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut request_line = String::new();
    if reader.read_line(&mut request_line)? == 0 {
        return Ok(());
    }

    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        return write_response(
            &mut stream,
            400,
            "Bad Request",
            r#"{"error":"malformed HTTP request line"}"#,
        );
    }

    let method = parts[0];
    let target = parts[1];

    let mut content_length: usize = 0;
    loop {
        let mut header = String::new();
        if reader.read_line(&mut header)? == 0 || header == "\r\n" || header == "\n" {
            break;
        }
        if let Some((k, v)) = header.split_once(':') {
            if k.trim().eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse::<usize>().unwrap_or(0);
            }
        }
    }

    if content_length > 65_536 {
        return write_response(
            &mut stream,
            413,
            "Payload Too Large",
            r#"{"error":"request body exceeds 64 KiB limit"}"#,
        );
    }

    let mut body_buf = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body_buf)?;
    }
    let body = String::from_utf8_lossy(&body_buf);

    let (status, reason, payload) = route_request(method, target, &body, state);
    write_response(&mut stream, status, reason, &payload)
}

fn route_request(method: &str, target: &str, body: &str, state: &AppState) -> (u16, &'static str, String) {
    if method == "OPTIONS" {
        return (204, "No Content", String::new());
    }

    let (path, query_str) = target.split_once('?').unwrap_or((target, ""));
    let query = parse_query(query_str);

    match (method, path) {
        ("GET", "/healthz") => (
            200,
            "OK",
            r#"{"status":"ok","service":"silver-cloud-atelier-api","version":"0.1.0"}"#.to_string(),
        ),
        ("GET", "/readyz") => (
            200,
            "OK",
            r#"{"status":"ready","engine":"bespoke-valuation-v1"}"#.to_string(),
        ),
        ("GET", "/api/v1/materials") => (200, "OK", materials_json()),
        ("GET", "/api/v1/catalog") => (200, "OK", catalog_json(&query)),
        ("POST", "/api/v1/valuations") => match parse_valuation_payload(body) {
            Ok((req, _obj)) => match calculate_valuation(&req) {
                Ok(breakdown) => (200, "OK", valuation_json(&req, &breakdown)),
                Err(msg) => (400, "Bad Request", error_json(&msg)),
            },
            Err(msg) => (400, "Bad Request", error_json(&msg)),
        },
        ("POST", "/api/v1/commissions") => match create_commission(body, state) {
            Ok(rec) => (201, "Created", commission_json(&rec)),
            Err(msg) => (400, "Bad Request", error_json(&msg)),
        },
        ("GET", "/api/v1/commissions") => {
            let guard = state.commissions.lock().expect("commissions mutex poisoned");
            let items: Vec<String> = guard.iter().map(commission_json).collect();
            (
                200,
                "OK",
                format!(r#"{{"count":{},"commissions":[{}]}}"#, items.len(), items.join(",")),
            )
        }
        _ => (
            404,
            "Not Found",
            error_json(&format!("route '{} {}' not found", method, path)),
        ),
    }
}

fn parse_query(q: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in q.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (k, v) = pair.split_once('=').unwrap_or((pair, ""));
        map.insert(k.to_ascii_lowercase(), v.to_ascii_lowercase());
    }
    map
}

fn parse_valuation_payload(body: &str) -> Result<(ValuationRequest, HashMap<String, JsonValue>), String> {
    let obj = parse_flat_object(body)?;

    let piece_str = required_str(&obj, "piece_type")?;
    let metal_str = required_str(&obj, "metal")?;
    let gem_str = required_str(&obj, "gemstone")?;
    let carat_weight = required_num(&obj, "carat_weight")?;

    let clarity = match optional_str(&obj, "clarity") {
        Some(c) => ClarityGrade::parse(&c)?,
        None => ClarityGrade::Vvs1,
    };

    let delivery_tier = match optional_str(&obj, "delivery_tier") {
        Some(d) => DeliveryTier::parse(&d)?,
        None => DeliveryTier::StandardArmored,
    };

    let pave_halo = match obj.get("pave_halo") {
        Some(JsonValue::Bool(b)) => *b,
        None | Some(JsonValue::Null) => false,
        _ => return Err("pave_halo must be a boolean".to_string()),
    };

    let engraving = optional_str(&obj, "engraving");

    let req = ValuationRequest {
        piece_type: PieceType::parse(&piece_str)?,
        metal: Metal::parse(&metal_str)?,
        gemstone: Gemstone::parse(&gem_str)?,
        carat_weight,
        clarity,
        pave_halo,
        engraving,
        delivery_tier,
    };

    Ok((req, obj))
}

fn create_commission(body: &str, state: &AppState) -> Result<CommissionRecord, String> {
    let (req, obj) = parse_valuation_payload(body)?;
    let client_name = required_str(&obj, "client_name")?;
    let client_email = required_str(&obj, "client_email")?;

    if client_name.trim().len() < 2 {
        return Err("client_name must be at least 2 characters".to_string());
    }
    if !client_email.contains('@') || !client_email.contains('.') {
        return Err("client_email must be a valid email address".to_string());
    }

    let breakdown = calculate_valuation(&req)?;
    let epoch = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let mut guard = state.commissions.lock().expect("commissions mutex poisoned");
    let seq = guard.len() + 1;
    let reference = format!("SC-2026-{:04}", seq);

    let record = CommissionRecord {
        reference,
        client_name: client_name.trim().to_string(),
        client_email: client_email.trim().to_string(),
        piece_type: req.piece_type.as_str().to_string(),
        metal: req.metal.as_str().to_string(),
        gemstone: req.gemstone.as_str().to_string(),
        carat_weight: req.carat_weight,
        clarity: req.clarity.as_str().to_string(),
        pave_halo: req.pave_halo,
        engraving: req.engraving,
        delivery_tier: req.delivery_tier.as_str().to_string(),
        total_usd: breakdown.total_usd,
        lead_time_weeks: breakdown.lead_time_weeks,
        hallmark_preview: breakdown.hallmark_preview,
        created_epoch_secs: epoch,
    };

    guard.push(record.clone());
    Ok(record)
}

fn required_str(obj: &HashMap<String, JsonValue>, key: &str) -> Result<String, String> {
    match obj.get(key) {
        Some(JsonValue::String(s)) if !s.trim().is_empty() => Ok(s.clone()),
        _ => Err(format!("missing or invalid string field '{}'", key)),
    }
}

fn optional_str(obj: &HashMap<String, JsonValue>, key: &str) -> Option<String> {
    match obj.get(key) {
        Some(JsonValue::String(s)) if !s.trim().is_empty() => Some(s.clone()),
        _ => None,
    }
}

fn required_num(obj: &HashMap<String, JsonValue>, key: &str) -> Result<f64, String> {
    match obj.get(key) {
        Some(JsonValue::Number(n)) => Ok(*n),
        _ => Err(format!("missing or invalid numeric field '{}'", key)),
    }
}

fn error_json(message: &str) -> String {
    format!(r#"{{"error":{}}}"#, escape_json(message))
}

fn materials_json() -> String {
    let metals = [Metal::Platinum, Metal::Champagne, Metal::White, Metal::Sterling]
        .iter()
        .map(|m| {
            format!(
                r#"{{"id":{},"name":{},"hallmark":{},"rate_per_gram_usd":{:.2},"storefront_delta_usd":{:.0}}}"#,
                escape_json(m.as_str()),
                escape_json(m.display_name()),
                escape_json(m.hallmark_code()),
                m.rate_per_gram_usd(),
                m.storefront_delta_usd()
            )
        })
        .collect::<Vec<_>>()
        .join(",");

    let gems = [
        Gemstone::Diamond,
        Gemstone::Moonstone,
        Gemstone::Sapphire,
        Gemstone::Pearl,
        Gemstone::Emerald,
    ]
    .iter()
    .map(|g| {
        format!(
            r#"{{"id":{},"name":{},"base_per_carat_usd":{:.2}}}"#,
            escape_json(g.as_str()),
            escape_json(g.display_name()),
            g.base_per_carat_usd()
        )
    })
    .collect::<Vec<_>>()
    .join(",");

    format!(
        r#"{{"metals":[{}],"gemstones":[{}],"clarity_grades":["FL","VVS1","VS1","ATELIER_SELECT"],"delivery_tiers":["standard_armored","priority_vault","white_glove_courier"]}}"#,
        metals, gems
    )
}

fn catalog_json(query: &HashMap<String, String>) -> String {
    let items: Vec<String> = signature_catalog()
        .iter()
        .filter(|item| {
            query
                .get("category")
                .map(|c| c == "all" || item.category == c)
                .unwrap_or(true)
        })
        .filter(|item| query.get("metal").map(|m| item.metal == m).unwrap_or(true))
        .filter(|item| query.get("gem").map(|g| item.gemstone == g).unwrap_or(true))
        .map(|item| {
            format!(
                r#"{{"id":{},"name":{},"category":{},"piece_type":{},"metal":{},"gemstone":{},"price_usd":{},"badge":{},"weight_grams":{:.1}}}"#,
                escape_json(item.id),
                escape_json(item.name),
                escape_json(item.category),
                escape_json(item.piece_type),
                escape_json(item.metal),
                escape_json(item.gemstone),
                item.price_usd,
                escape_json(item.badge),
                item.weight_grams
            )
        })
        .collect();

    format!(r#"{{"count":{},"items":[{}]}}"#, items.len(), items.join(","))
}

fn valuation_json(req: &ValuationRequest, b: &ValuationBreakdown) -> String {
    let engraving_val = match &req.engraving {
        Some(s) if !s.trim().is_empty() => escape_json(s.trim()),
        _ => "null".to_string(),
    };
    format!(
        r#"{{"piece_type":{},"metal":{},"metal_name":{},"gemstone":{},"gemstone_name":{},"carat_weight":{:.2},"clarity":{},"pave_halo":{},"engraving":{},"delivery_tier":{},"currency":{},"estimated_weight_grams":{:.1},"lead_time_weeks":{},"hallmark_preview":{},"breakdown":{{"base_craft_usd":{},"metal_value_usd":{},"gemstone_value_usd":{},"pave_halo_usd":{},"engraving_usd":{},"certification_usd":{},"insured_delivery_usd":{}}},"total_usd":{}}}"#,
        escape_json(req.piece_type.as_str()),
        escape_json(req.metal.as_str()),
        escape_json(req.metal.display_name()),
        escape_json(req.gemstone.as_str()),
        escape_json(req.gemstone.display_name()),
        req.carat_weight,
        escape_json(req.clarity.as_str()),
        req.pave_halo,
        engraving_val,
        escape_json(req.delivery_tier.as_str()),
        escape_json(b.currency),
        b.estimated_weight_grams,
        b.lead_time_weeks,
        escape_json(&b.hallmark_preview),
        b.base_craft_usd,
        b.metal_value_usd,
        b.gemstone_value_usd,
        b.pave_halo_usd,
        b.engraving_usd,
        b.certification_usd,
        b.insured_delivery_usd,
        b.total_usd
    )
}

fn commission_json(rec: &CommissionRecord) -> String {
    let engraving_val = match &rec.engraving {
        Some(s) if !s.trim().is_empty() => escape_json(s.trim()),
        _ => "null".to_string(),
    };
    format!(
        r#"{{"reference":{},"client_name":{},"client_email":{},"piece_type":{},"metal":{},"gemstone":{},"carat_weight":{:.2},"clarity":{},"pave_halo":{},"engraving":{},"delivery_tier":{},"total_usd":{},"lead_time_weeks":{},"hallmark_preview":{},"created_epoch_secs":{}}}"#,
        escape_json(&rec.reference),
        escape_json(&rec.client_name),
        escape_json(&rec.client_email),
        escape_json(&rec.piece_type),
        escape_json(&rec.metal),
        escape_json(&rec.gemstone),
        rec.carat_weight,
        escape_json(&rec.clarity),
        rec.pave_halo,
        engraving_val,
        escape_json(&rec.delivery_tier),
        rec.total_usd,
        rec.lead_time_weeks,
        escape_json(&rec.hallmark_preview),
        rec.created_epoch_secs
    )
}

fn write_response(stream: &mut TcpStream, status: u16, reason: &str, body: &str) -> std::io::Result<()> {
    let response = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n{}",
        status,
        reason,
        body.len(),
        body
    );
    stream.write_all(response.as_bytes())?;
    stream.flush()
}
