//! OpenCode storage parsers.
mod opencode;

pub use opencode::{
    discover_sources, discover_sources_from, discover_sources_with_errors,
    discover_sources_with_errors_from, parse_all, parse_all_with_errors, parse_source,
    OpenCodeSource, ParseError,
};
