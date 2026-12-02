export function CampoTexto({ etiqueta, ayuda, ...props }) {
  return (
    <label className="campo">
      {etiqueta}
      <input type="text" {...props} />
      {ayuda && <small>{ayuda}</small>}
    </label>
  );
}
