use clap::{Args, Parser, Subcommand};
use conversor_imagen_motor::tipos::{Ajustes, Redimension, Salida};

#[derive(Parser)]
#[command(
    name = "conversor-imagen",
    version,
    about = "Comprime, convierte y redimensiona imágenes.",
    help_template = "{about-with-newline}\nUso: {usage}\n\n{all-args}{after-help}",
    subcommand_help_heading = "Subcomandos"
)]
pub struct Cli {
    #[command(subcommand)]
    pub comando: Option<Comando>,
}

#[derive(Subcommand)]
pub enum Comando {
    /// Muestra la información de las imágenes.
    Info {
        #[arg(required = true, value_name = "RUTAS", num_args = 1..)]
        rutas: Vec<String>,
        /// Incluye las subcarpetas.
        #[arg(long)]
        recursivo: bool,
        /// Emite un objeto JSON por línea.
        #[arg(long)]
        json: bool,
    },
    /// Procesa las imágenes con los ajustes indicados.
    Procesar(Box<Procesar>),
    /// Abre el menú en una terminal interactiva.
    Interactivo,
}

#[derive(Args, Debug, Default)]
#[command(group(clap::ArgGroup::new("redimension").args(["porcentaje", "ancho", "alto", "caja"]).multiple(false)))]
pub struct Procesar {
    #[arg(required = true, value_name = "RUTAS", num_args = 1..)]
    pub rutas: Vec<String>,
    /// Incluye las subcarpetas.
    #[arg(long)]
    pub recursivo: bool,
    /// Formato de salida: original, jpeg, png o webp.
    #[arg(long, default_value = "original")]
    pub formato: String,
    /// Calidad de 1 a 100.
    #[arg(long, default_value_t = 80)]
    pub calidad: u32,
    /// Comprime sin pérdida.
    #[arg(long)]
    pub sin_perdida: bool,
    /// Máximo de bytes por imagen.
    #[arg(long)]
    pub tamano_objetivo: Option<u64>,
    /// Escala del 1 al 100 por ciento.
    #[arg(long)]
    pub porcentaje: Option<u32>,
    /// Ancho en píxeles.
    #[arg(long)]
    pub ancho: Option<u32>,
    /// Alto en píxeles.
    #[arg(long)]
    pub alto: Option<u32>,
    /// Caja máxima ANCHOxALTO en píxeles.
    #[arg(long, value_parser = caja)]
    pub caja: Option<(u32, u32)>,
    /// Conserva los metadatos.
    #[arg(long)]
    pub metadatos: bool,
    /// Carpeta de salida; por defecto, junto al original.
    #[arg(long)]
    pub carpeta: Option<String>,
    /// Sufijo para el nombre de salida.
    #[arg(long, default_value = "_min", allow_hyphen_values = true)]
    pub sufijo: String,
    /// Política: renombrar, omitir o sobrescribir.
    #[arg(long, default_value = "renombrar")]
    pub si_existe: String,
    /// Prevé destinos y conflictos sin escribir; no estima la compresión.
    #[arg(long)]
    pub dry_run: bool,
    /// Emite resultados y resumen como NDJSON.
    #[arg(long)]
    pub json: bool,
}

fn caja(valor: &str) -> Result<(u32, u32), String> {
    let (ancho, alto) = valor
        .split_once('x')
        .ok_or("La caja debe tener la forma ANCHOxALTO.")?;
    Ok((
        ancho.parse().map_err(|_| "Ancho inválido.")?,
        alto.parse().map_err(|_| "Alto inválido.")?,
    ))
}

impl Procesar {
    pub fn ajustes(&self) -> Result<Ajustes, String> {
        let redimension = if let Some(valor) = self.porcentaje {
            Redimension::Porcentaje { valor }
        } else if let Some(valor) = self.ancho {
            Redimension::Ancho { valor }
        } else if let Some(valor) = self.alto {
            Redimension::Alto { valor }
        } else if let Some((ancho, alto)) = self.caja {
            Redimension::Caja { ancho, alto }
        } else {
            Redimension::Ninguna
        };
        let ajustes = Ajustes {
            formato: self.formato.clone(),
            calidad: self.calidad,
            sin_perdida: self.sin_perdida,
            tamano_objetivo: self.tamano_objetivo,
            redimension,
            conservar_metadatos: self.metadatos,
            salida: Salida {
                carpeta: self.carpeta.clone(),
                sufijo: self.sufijo.clone(),
            },
            si_existe: self.si_existe.clone(),
        };
        ajustes.validar()?;
        Ok(ajustes)
    }
}
