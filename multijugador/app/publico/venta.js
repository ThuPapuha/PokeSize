// Precios de venta de las monedas antiguas que la ROM deja sin comprador (los del juego original).
export function precioVenta(id, precio) {
  if (id === 157) return 1000; // Real de Cobre
  if (id === 158) return 5000; // Real de Plata
  if (id === 159) return 10000; // Real de Oro
  return Math.floor(precio / 2);
}
