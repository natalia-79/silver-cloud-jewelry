use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq)]
pub enum JsonValue {
    Null,
    Bool(bool),
    Number(f64),
    String(String),
}

pub fn escape_json(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 2);
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// Parses a flat JSON object of scalar values (strings, numbers, booleans, null).
pub fn parse_flat_object(input: &str) -> Result<HashMap<String, JsonValue>, String> {
    let bytes = input.as_bytes();
    let mut i = 0;

    let skip_ws = |idx: &mut usize| {
        while *idx < bytes.len() && bytes[*idx].is_ascii_whitespace() {
            *idx += 1;
        }
    };

    skip_ws(&mut i);
    if i >= bytes.len() || bytes[i] != b'{' {
        return Err("expected JSON object starting with '{'".to_string());
    }
    i += 1;

    let mut map = HashMap::new();
    skip_ws(&mut i);
    if i < bytes.len() && bytes[i] == b'}' {
        return Ok(map);
    }

    loop {
        skip_ws(&mut i);
        let key = parse_string(input, &mut i)?;
        skip_ws(&mut i);
        if i >= bytes.len() || bytes[i] != b':' {
            return Err("expected ':' after object key".to_string());
        }
        i += 1;
        skip_ws(&mut i);

        let value = if i >= bytes.len() {
            return Err("unexpected end of JSON input".to_string());
        } else if bytes[i] == b'"' {
            JsonValue::String(parse_string(input, &mut i)?)
        } else if input[i..].starts_with("true") {
            i += 4;
            JsonValue::Bool(true)
        } else if input[i..].starts_with("false") {
            i += 5;
            JsonValue::Bool(false)
        } else if input[i..].starts_with("null") {
            i += 4;
            JsonValue::Null
        } else {
            let start = i;
            while i < bytes.len()
                && (bytes[i].is_ascii_digit()
                    || matches!(bytes[i], b'-' | b'+' | b'.' | b'e' | b'E'))
            {
                i += 1;
            }
            let num_str = &input[start..i];
            let num = num_str
                .parse::<f64>()
                .map_err(|_| format!("invalid number '{}'", num_str))?;
            JsonValue::Number(num)
        };

        map.insert(key, value);
        skip_ws(&mut i);
        if i >= bytes.len() {
            return Err("unterminated JSON object".to_string());
        }
        match bytes[i] {
            b',' => i += 1,
            b'}' => break,
            other => return Err(format!("unexpected token '{}'", other as char)),
        }
    }

    Ok(map)
}

fn parse_string(input: &str, idx: &mut usize) -> Result<String, String> {
    let bytes = input.as_bytes();
    if *idx >= bytes.len() || bytes[*idx] != b'"' {
        return Err("expected double quote to start JSON string".to_string());
    }
    *idx += 1;

    let mut out = String::new();
    let chars = input[*idx..].char_indices();
    let mut escaped = false;

    for (offset, ch) in chars {
        if escaped {
            match ch {
                '"' => out.push('"'),
                '\\' => out.push('\\'),
                '/' => out.push('/'),
                'n' => out.push('\n'),
                'r' => out.push('\r'),
                't' => out.push('\t'),
                other => out.push(other),
            }
            escaped = false;
            continue;
        }
        if ch == '\\' {
            escaped = true;
        } else if ch == '"' {
            *idx += offset + 1;
            return Ok(out);
        } else {
            out.push(ch);
        }
    }

    Err("unterminated JSON string".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_flat_valuation_payload() {
        let raw = r#"{"piece_type":"ring","metal":"platinum","carat_weight":2.1,"pave_halo":true,"engraving":"Luna \"26\""}"#;
        let obj = parse_flat_object(raw).expect("valid JSON");
        assert_eq!(obj.get("piece_type"), Some(&JsonValue::String("ring".into())));
        assert_eq!(obj.get("carat_weight"), Some(&JsonValue::Number(2.1)));
        assert_eq!(obj.get("pave_halo"), Some(&JsonValue::Bool(true)));
        assert_eq!(obj.get("engraving"), Some(&JsonValue::String("Luna \"26\"".into())));
        assert_eq!(escape_json("Luna \"26\""), "\"Luna \\\"26\\\"\"");
    }
}
