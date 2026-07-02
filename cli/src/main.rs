mod lua;
mod providers;
mod server;

use clap::{Parser, Subcommand};
use std::path::PathBuf;

#[derive(Parser)]
#[command(
    name = "prompt2prompt",
    version,
    about = "Migrate prompts between LLM providers and models.\nServes the Prompt2Prompt web UI locally and proxies provider calls, including custom Lua-defined endpoints."
)]
struct Cli {
    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Start the local server and open the web UI (default)
    Serve {
        /// Port to listen on
        #[arg(short, long, default_value_t = 8787)]
        port: u16,
        /// Do not open the browser automatically
        #[arg(long)]
        no_open: bool,
        /// Extra directory to load Lua provider modules from
        #[arg(long)]
        providers_dir: Option<PathBuf>,
    },
    /// List built-in providers and loaded Lua provider modules
    Providers {
        /// Extra directory to load Lua provider modules from
        #[arg(long)]
        providers_dir: Option<PathBuf>,
    },
}

fn main() -> anyhow::Result<()> {
    let cli = Cli::parse();
    match cli.command.unwrap_or(Command::Serve {
        port: 8787,
        no_open: false,
        providers_dir: None,
    }) {
        Command::Serve {
            port,
            no_open,
            providers_dir,
        } => {
            let runtime = tokio::runtime::Runtime::new()?;
            runtime.block_on(server::serve(port, !no_open, providers_dir))
        }
        Command::Providers { providers_dir } => {
            println!("Built-in providers:");
            for id in providers::BUILTIN_IDS {
                println!("  {id}");
            }
            let modules = lua::load_modules(providers_dir.as_deref())?;
            if modules.is_empty() {
                println!(
                    "\nNo Lua provider modules found. Drop .lua files into:\n  {}",
                    lua::default_providers_dir().display()
                );
            } else {
                println!("\nLua providers:");
                for module in &modules {
                    println!("  {} ({})", module.name, module.path.display());
                    for model in &module.models {
                        println!("    - {}", model.id);
                    }
                }
            }
            Ok(())
        }
    }
}
