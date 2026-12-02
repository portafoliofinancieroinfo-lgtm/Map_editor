export function TablaRiego({ plantas }) {
  return (
    <table className="tabla-riego">
      <thead><tr><th>Planta</th><th>Luz</th><th>Riego</th></tr></thead>
      <tbody>{plantas.map((p) => <tr key={p.nombre}><td>{p.nombre}</td><td>{p.luz}</td><td>{p.riego} días</td></tr>)}</tbody>
    </table>
  );
}
