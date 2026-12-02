/* Módulo de ejemplo. El contenido de la llamada es JSON estricto. */
MAPA.modulo({
  "id": "01",
  "nombre": "Ejemplos",
  "objetos": [
    {
      "id": "EJ-01",
      "nombre": "Botón",
      "apps": ["Ejemplo"],
      "nota": "Acción principal, secundaria y deshabilitada.",
      "variantes": [
        {"nombre": "Principal", "html": "<button type='button' class='ej-boton'>Guardar receta</button>"},
        {"nombre": "Secundario", "html": "<button type='button' class='ej-boton secundario'>Cancelar</button>"},
        {"nombre": "Deshabilitado", "html": "<button type='button' class='ej-boton' disabled>Guardar receta</button>"}
      ]
    },
    {
      "id": "EJ-02",
      "nombre": "Campo de texto",
      "apps": ["Ejemplo"],
      "variantes": [
        {"nombre": "Con ayuda", "html": "<label class='ej-campo'>Nombre de la planta<input type='text' placeholder='Helecho del balcón'><small>Como la llame en casa.</small></label>"}
      ]
    },
    {
      "id": "EJ-03",
      "nombre": "Tarjeta",
      "apps": ["Ejemplo"],
      "variantes": [
        {"nombre": "Con acción", "html": "<article class='ej-tarjeta'><h3>Albahaca</h3><p>Regar cada dos días.</p><button type='button' class='ej-boton'>Marcar regada</button></article>"}
      ]
    },
    {
      "id": "EJ-04",
      "nombre": "Tabla",
      "apps": ["Ejemplo"],
      "variantes": [
        {"nombre": "Simple", "html": "<table class='ej-tabla'><thead><tr><th>Planta</th><th>Luz</th><th>Riego</th></tr></thead><tbody><tr><td>Albahaca</td><td>Alta</td><td>2 días</td></tr><tr><td>Helecho</td><td>Baja</td><td>3 días</td></tr></tbody></table>"}
      ]
    }
  ]
});
