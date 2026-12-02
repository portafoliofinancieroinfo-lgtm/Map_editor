export function Boton({ secundario, children, ...props }) {
  return <button type="button" className={secundario ? 'boton secundario' : 'boton'} {...props}>{children}</button>;
}
