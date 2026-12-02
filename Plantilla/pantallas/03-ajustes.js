/* Módulo interactivo: Ajustes */
MAPA.pantalla({
  "id": "ajustes",
  "nombre": "Ajustes",
  "grupo": "Sistema",
  "nota": "Interruptores interactivos visuales y confirmación en modal.",
  "html": "<div style=\"display:grid;gap:16px;max-width:640px\"><div class=\"ej-cabecera\"><div><h1>Ajustes del huerto</h1><p>Prueba el contraste de controles, interruptores y diálogos de alerta.</p></div></div><div class=\"ej-switch\"><div><strong>Recordatorios diarios</strong><div style=\"color:var(--text-secondary)\">Mostrar aviso al abrir cuando existan riegos vencidos.</div></div><button type=\"button\" class=\"ej-switch-btn prendido\" data-toggle=\"prendido\" aria-label=\"Alternar recordatorios\"></button></div><div class=\"ej-switch\"><div><strong>Vista compacta en tablas</strong><div style=\"color:var(--text-secondary)\">Reduce el alto de filas para ver más plantas juntas.</div></div><button type=\"button\" class=\"ej-switch-btn\" data-toggle=\"prendido\" aria-label=\"Alternar vista compacta\"></button></div><label class=\"ej-campo\">Hora preferida de riego<input type=\"text\" value=\"18:30\"><small>Formato 24 h local.</small></label><div class=\"ej-fila\"><button type=\"button\" class=\"ej-boton\" data-ir=\"plantas\">Guardar y volver</button><button type=\"button\" class=\"ej-boton secundario\" data-dialogo=\"confirmar-reinicio\">Restablecer demo</button></div></div>",
  "dialogos": [
    {
      "id": "confirmar-reinicio",
      "nombre": "¿Restablecer preferencias?",
      "html": "<div class=\"ej-form\"><p style=\"margin:0;color:var(--text-secondary)\">Esta acción sirve para revisar el estilo de diálogos de confirmación en claro, oscuro y estilos A/B.</p><div class=\"ej-acciones-modal\"><button type=\"button\" class=\"ej-boton secundario\" data-cerrar=\"true\">Cancelar</button><button type=\"button\" class=\"ej-boton\" data-cerrar=\"true\">Sí, confirmar</button></div></div>"
    }
  ]
});
