import { Boton } from './Boton.jsx';

export function TarjetaPlanta({ nombre, riego, alRegar }) {
  return (
    <article className="tarjeta-planta">
      <h3>{nombre}</h3>
      <p>Regar cada {riego} días.</p>
      <Boton onClick={alRegar}>Marcar regada</Boton>
    </article>
  );
}
