//! OpenCode storage parsers.
mod opencode;

pub use opencode::{
    discover_sources, discover_sources_from, parse_all, parse_source, OpenCodeSource, ParseError,
};
