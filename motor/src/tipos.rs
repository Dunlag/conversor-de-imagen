use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Ajustes {
    pub formato: String,
    pub calidad: u32,
    pub sin_perdida: bool,
    pub tamano_objetivo: Option<u64>,
    pub redimension: Redimension,
    pub conservar_metadatos: bool,
    pub salida: Salida,
    pub si_existe: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(tag = "modo", rename_all = "snake_case")]
pub enum Redimension {
    Ninguna,
    Porcentaje { valor: u32 },
    Ancho { valor: u32 },
    Alto { valor: u32 },
    Caja { ancho: u32, alto: u32 },
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Salida {
    pub carpeta: Option<String>,
    pub sufijo: String,
}

impl Default for Ajustes {
    fn default() -> Self {
        Self {
            formato: "original".into(),
            calidad: 80,
            sin_perdida: false,
            tamano_objetivo: None,
            redimension: Redimension::Ninguna,
            conservar_metadatos: false,
            salida: Salida {
                carpeta: None,
                sufijo: "_min".into(),
            },
            si_existe: "renombrar".into(),
        }
    }
}

impl Ajustes {
    pub fn validar(&self) -> Result<(), String> {
        if !["original", "jpeg", "png", "webp"].contains(&self.formato.as_str()) {
            return Err("El formato de salida no es válido.".into());
        }
        if !(1..=100).contains(&self.calidad) {
            return Err("La calidad debe estar entre 1 y 100.".into());
        }
        if self
            .tamano_objetivo
            .is_some_and(|v| v == 0 || usize::try_from(v).is_err())
        {
            return Err("El tamaño objetivo debe ser un número de bytes positivo válido.".into());
        }
        let valido = match self.redimension {
            Redimension::Ninguna => true,
            Redimension::Porcentaje { valor } => (1..=100).contains(&valor),
            Redimension::Ancho { valor } | Redimension::Alto { valor } => valor > 0,
            Redimension::Caja { ancho, alto } => ancho > 0 && alto > 0,
        };
        if !valido {
            return Err(
                "La redimensión requiere porcentaje de 1 a 100 o dimensiones positivas en píxeles."
                    .into(),
            );
        }
        if !["renombrar", "omitir", "sobrescribir"].contains(&self.si_existe.as_str()) {
            return Err("La política de archivos existentes no es válida.".into());
        }
        if self.salida.sufijo.contains(['/', '\\', '\0'])
            || self
                .salida
                .carpeta
                .as_ref()
                .is_some_and(|v| v.is_empty() || v.contains('\0'))
        {
            return Err("La carpeta o el sufijo de salida no son válidos.".into());
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct InfoImagen {
    pub ruta: String,
    pub nombre: String,
    pub formato: String,
    pub ancho: u32,
    pub alto: u32,
    pub peso: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct ResultadoArchivo {
    pub ruta: String,
    pub salida: String,
    pub ok: bool,
    pub ya_optimizado: bool,
    /// `si_existe: "omitir"` y el destino ya existía: no es un fallo, no se escribió nada.
    pub omitido: bool,
    pub peso_antes: u64,
    pub peso_despues: u64,
    pub error: Option<String>,
}

#[derive(Clone, Serialize)]
pub struct Progreso {
    pub id_lote: String,
    pub hechos: usize,
    pub total: usize,
    pub resultado: ResultadoArchivo,
}
#[derive(Clone, Serialize)]
pub struct Fin {
    pub id_lote: String,
    pub ok: usize,
    pub omitidos: usize,
    pub fallidos: usize,
    pub bytes_antes: u64,
    pub bytes_despues: u64,
    pub cancelado: bool,
}
