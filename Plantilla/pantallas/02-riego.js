/* Módulo interactivo: Calendario de riego */
MAPA.pantalla({
  "id": "riego",
  "nombre": "Calendario riego",
  "grupo": "Módulos",
  "origen": "src/components/TablaRiego.jsx",
  "nota": "Vista tabular con filtros de estado y diálogo de detalle por fila.",
  "html": "<div data-tab-grupo=\"filtro-riego\" style=\"display:grid;gap:16px\"><div class=\"ej-cabecera\"><div><h1>Calendario de riego</h1><p>Filtra por estado o abre el detalle de una tarea.</p></div><div class=\"ej-fila\"><button type=\"button\" class=\"ej-boton secundario\" data-ir=\"plantas\">Volver a plantas</button></div></div><div class=\"ej-fila\"><button type=\"button\" class=\"ej-boton activo\" data-tab=\"hoy\">Para hoy (3)</button><button type=\"button\" class=\"ej-boton secundario\" data-tab=\"proximos\">Próximos días (2)</button><button type=\"button\" class=\"ej-boton secundario\" data-tab=\"historial\">Completados</button></div><div data-panel=\"hoy\"><table class=\"ej-tabla\"><thead><tr><th>Planta</th><th>Ubicación</th><th>Frecuencia</th><th>Acción</th></tr></thead><tbody><tr><td>Albahaca</td><td>Balcón</td><td>Cada 2 días</td><td><button type=\"button\" class=\"ej-boton secundario\" data-dialogo=\"detalle-riego\">Detalle</button></td></tr><tr><td>Helecho</td><td>Interior</td><td>Cada 3 días</td><td><button type=\"button\" class=\"ej-boton secundario\" data-dialogo=\"detalle-riego\">Detalle</button></td></tr><tr><td>Menta</td><td>Balcón</td><td>Cada 2 días</td><td><button type=\"button\" class=\"ej-boton secundario\" data-dialogo=\"detalle-riego\">Detalle</button></td></tr></tbody></table></div><div data-panel=\"proximos\" hidden><table class=\"ej-tabla\"><thead><tr><th>Planta</th><th>Próximo riego</th><th>Nota</th></tr></thead><tbody><tr><td>Potus</td><td>En 2 días</td><td>Revisar humedad de la tierra</td></tr><tr><td>Romero</td><td>En 4 días</td><td>Riego ligero</td></tr></tbody></table></div><div data-panel=\"historial\" hidden><div class=\"ej-vacio\"><p>2 riegos registrados esta semana.</p><button type=\"button\" class=\"ej-boton secundario\" data-ir=\"plantas\">Ir a mis plantas</button></div></div></div>",
  "dialogos": [
    {
      "id": "detalle-riego",
      "nombre": "Detalle del riego",
      "html": "<div class=\"ej-form\"><p style=\"margin:0\"><strong>Albahaca · Balcón</strong></p><p style=\"margin:0;color:var(--text-secondary)\">Cantidad sugerida: 250 ml al atardecer. Evitar mojar las hojas.</p><label class=\"ej-campo\">Nota rápida<input type=\"text\" placeholder=\"Ej. Tierra ligeramente húmeda\"></label><div class=\"ej-acciones-modal\"><button type=\"button\" class=\"ej-boton secundario\" data-cerrar=\"true\">Cerrar</button><button type=\"button\" class=\"ej-boton\" data-cerrar=\"true\">Confirmar riego</button></div></div>"
    }
  ]
});
