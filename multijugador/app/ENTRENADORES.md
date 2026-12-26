# Entrenadores que te ven y te retan

Guía para añadir, cambiar o arreglar a los entrenadores de Mayab (los de los sacbés, los gimnasios y
las cuevas). Está escrita para que la pueda seguir una persona o una IA sin leer todo el código.

## En corto

```
1. Edita historia/entrenadores.json   (o el diseño del mapa, si es un entrenador nuevo de un sacbé)
2. node herramientas/mayab.mjs        vuelve a armar la región (no necesita la ROM)
3. node herramientas/entrenadores.mjs el revisor: qué ve y con qué pelea cada uno; avisa si algo está mal
4. npm test
5. Reinicia el servidor               los mapas se cargan al arrancar
```

Si el paso 3 termina en `0 problemas, 0 que solo hablan`, todos funcionan.

## Cómo funciona

Un NPC es **entrenador de verdad** si en su mapa (`datos/mapas/100.n.json`) trae `ruta`: su clave.
Sin `ruta` es alguien que solo habla, aunque tenga `entrenador: true`.

```
das un paso ─► servidor.paso ─► Entrenadores.alPisar ─► ¿estás en una casilla que ve alguno pendiente?
                                                           │ sí
              te_vio { i, pasos, dir }  ◄──────────────────┤   (el navegador pone el ¡! y lo hace caminar)
              dialogo { textos, seguir: true } ◄───────────┘   (lo que dice al retarte)
cierras el texto ─► historia_seguir ─► Entrenadores.pelear ─► Peleas.empezarEntrenador
ganas ─► Entrenadores.alTerminar ─► su clave queda en cuenta.historia.entrenadores (ya no te ve)
```

- **Lo que ve:** hasta `vista` casillas en línea recta hacia donde mira; se corta con una pared, un
  escalón u otro NPC (`casillasQueVe` en `servidor/entrenadores.mjs`).
- **Los que giran** (`mov: "mirar"`, con `dirs`): los gira el servidor cada 2–4 s (`Npcs.girar`) y si
  al voltearse te ven parado ahí, también te retan (`Entrenadores.alGirar`). El navegador no los gira
  por su cuenta: así lo que ves es lo que el servidor usa.
- **Los atentos** (`alerta: true`, en los proyectos de Kanto, Johto y Hoenn): también ven hacia los otros
  tres lados, aunque estén volteados. Si te ven por otro lado, el servidor los voltea hacia ti (todos lo
  ven) y te retan (`Entrenadores.teVe`).
- **En la pelea** el servidor manda su sprite (`npc: { s }` en el mensaje `combate`) y el navegador saca
  su dibujo de frente de `datos/combate/interfaz/rivales.*` (`herramientas/rivales.mjs`): entra desde la
  izquierda y se va al sacar a su Pokémon. Los rivales de la historia mandan el sprite de su personaje.
- **Hablarle** de frente hace lo mismo que si te viera (`Entrenadores.hablar`); ya vencido dice su
  texto de `vencido`.
- **Solo con cuenta** (la historia activa) y con algún Pokémon en pie. A un invitado le dicen que
  vuelva cuando tenga su aventura.
- **Su equipo** (`equipoDe`) sale, en este orden, de:
  1. `equipo.sets`: escrito a mano, `[{ especie, nivel, movs? }]`;
  2. `equipo.especies` + `equipo.niveles`: una reserva; lleva `cuantos` al azar, ya evolucionados si
     su nivel alcanza;
  3. los Pokémon salvajes de su mapa.

  Siempre es el mismo: el azar usa una semilla que sale de su clave.

| Archivo | Qué hace |
| --- | --- |
| `historia/entrenadores.json` | **Las reglas**: quién pelea con qué. Es lo que normalmente se edita. |
| `herramientas/entrenadores.mjs` | El armador (aplica las reglas al generar Mayab) y el revisor. |
| `herramientas/mayab.mjs` | Arma la región; llama al armador para cada mapa. |
| `herramientas/lienzo.mjs` | `L.entrenador(...)`: pone uno en un mapa diseñado. |
| `herramientas/npcs.mjs` | Lee los NPCs de la ROM; marca `entrenador` y su `vista`. |
| `servidor/entrenadores.mjs` | Verte, retarte, armar su equipo y recordar a quién venciste. |
| `servidor/npcs.mjs` | Dónde está cada NPC; pasea a unos y gira a los entrenadores. |
| `publico/juego.js` | El ¡!, la caminata hacia ti (`te_vio`, `avanzarVisto`) y el regreso a su lugar. |
| `pruebas/entrenadores.test.mjs` | Las pruebas de todo lo anterior. |

## De dónde salen

1. **De los diseños** (los sacbés): `L.entrenador` en `herramientas/disenos/<lugar>.mjs`. Su clave
   es `<diseño>-<n>` (`sacbe-1-2`), donde `n` es su lugar en la lista de personajes del diseño
   (cuentan los `L.npc` y los `L.entrenador`, en el orden en que se escriben, desde 0).
2. **De la ROM** (gimnasios, cuevas y templos que Mayab reutiliza): el extractor marca como
   `entrenador` a los que en la ROM retan. Su clave es la instancia del mapa y su número, con
   guiones: el NPC 2 de `15.1@gym-progreso` es `15-1-gym-progreso-2`.

Al generar Mayab, el armador recorre a todos los marcados y, según las reglas, les pone clave,
nombre, vista y equipo. La clave de cada uno sale en el revisor.

## El revisor

```
node herramientas/entrenadores.mjs                  todos
node herramientas/entrenadores.mjs --problemas      solo los que tienen algo mal
node herramientas/entrenadores.mjs --mapa sacbe-1   además dibuja ese lugar (o un id: 100.8)
```

Cada renglón: clave, nombre, casilla, hacia dónde mira (`gira` si voltea), vista, cuántas casillas ve
y su equipo. El dibujo usa `#` pared, `.` suelo, `"` hierba, `W` puerta, `N` alguien, `T` entrenador
y `!` las casillas que ve. Sirve para comprobar que un camino sí pasa por delante de alguien.

Problemas que detecta: no ve ninguna casilla (mira a una pared), nadie puede llegar a las casillas
que ve, no tiene con qué pelear, no dice nada, clave inválida o repetida, y los marcados como
entrenador que se quedaron sin reto ("solo hablan"). Sale con error si hay alguno.

## Recetas

### Añadir un entrenador a un sacbé

En `herramientas/disenos/<lugar>.mjs`, dentro de `dibujar(L)`:

```js
L.entrenador(12, 8, 35, 'JOVEN Pacal', ['¡Mis POKéMON y yo entrenamos a diario!'], ['Me falta entrenar más.'],
  { dir: 4, vista: 5, n: 2 });
// x, y, gráfico (graphicsId de la ROM), nombre, lo que dice al retarte, lo que dice vencido,
// { dir: 1 abajo, 2 arriba, 3 izquierda, 4 derecha; vista: casillas; n: cuántos Pokémon }
```

Escríbelo **después** de los personajes que ya tiene el diseño (ver "Para no romper nada") y ponlo
mirando al camino por el que se pasa. Así queda quieto; para que voltee, dale `"mov": "mirar"` con
su clave en `historia/entrenadores.json`. Los diseños se dibujan con los gráficos de la ROM, así que
este paso sí necesita la ROM: `node herramientas/extraer.mjs <rom> --solo-mapas`. Luego el revisor.

### Cambiar con qué pelean los de un lugar

En `historia/entrenadores.json`, en `reglas`. Cada regla se aplica a los entrenadores de un mapa
(`en`: su instancia en `mundo.json`) o de un lugar (`lugar`); sin ninguno de los dos, a todos. Se
aplican en orden y **la de más abajo gana**.

```json
{ "lugar": "anillo-cenotes", "tipo": "Dragón" },
{ "en": "15.1@gym-progreso", "gimnasio": 4 },
{ "lugar": "xibalba", "especies": ["Crobat", "Weezing"], "niveles": [64, 66], "cuantos": 3,
  "nombre": "Recluta de Xtabay", "estilo": "malo", "vencido": ["Xtabay no olvida..."] }
```

| Campo | Qué hace |
| --- | --- |
| `gimnasio: n` | Del tipo del gimnasio `n` (`mayab.json`), 2 a 4 niveles abajo del Pokémon más bajo de su líder. |
| `tipo: "Agua"` | Especies de ese tipo de las zonas salvajes de su altura. |
| `especies: [...]` | Esa reserva (nombres en inglés, como en `mayab.json`). |
| `zona: "lugar"` | Los salvajes de ese lugar. |
| `niveles: [a, b]` | Entre qué niveles. Sin esto, alrededor del tope de su lugar. |
| `cuantos` | Cuántos Pokémon lleva (1 a 6). |
| `vista` | Casillas que ve (1 a 8). Sin esto: la suya o `porDefecto.vista`, y nunca menos de `porDefecto.vistaMinima`. |
| `estilo` | `entrenador`, `malo`, `gimnasio`, `rival` o `jefe` (música y premio). |
| `nombre`, `clase` | Nombre fijo para todos, o solo la clase (`"clase": "GUARDIA"` → `GUARDIA Pacal`). |
| `vencido: [...]` | Lo que dicen cuando ya les ganaste. |

Sin `gimnasio`, `tipo`, `especies` ni `zona`, pelean con los salvajes de su lugar (`zonasSalvajes`).

### Ajustar a uno solo

En `entrenadores`, con su clave. Acepta lo mismo que una regla (y le gana a todas), más:

```json
"entrenadores": {
  "15-1-gym-progreso-2": {
    "nombre": "MARINERO Tacho",
    "equipo": [{ "especie": "Gyarados", "nivel": 34 }, { "especie": "Pelipper", "nivel": 33, "movs": ["Surf", "Air Slash"] }],
    "reto": ["¡El mar no perdona!"], "vencido": ["Me hundiste..."],
    "dir": 3, "mov": "mirar", "vista": 6
  },
  "24-31-1": { "quitar": true, "nota": "cuarto al que no se puede llegar" }
}
```

- `equipo`: escrito a mano; no evoluciona solo ni se sortea. `movs` son nombres en inglés; los que
  la especie no aprenda se ignoran y, si no queda ninguno (o no pones `movs`), usa los de su nivel.
- `dir` y `mov` (`"quieto"` o `"mirar"`): hacia dónde mira y si voltea.
- `reto`: cambia lo que dice al retarte.
- `quitar: true`: deja de ser entrenador (queda como alguien que solo habla).

### Nombres

Los de los diseños traen el suyo. A los de la ROM se les arma `CLASE Nombre`: la clase sale de
`clases` según su gráfico y el nombre de `nombres.el` o `nombres.ella` (según `ellas`), siempre el
mismo para cada clave y sin repetirse mientras alcancen. Si su texto empieza con `NOMBRE: `, ese es
su nombre.

## Para no romper nada

- **No cambies claves ya usadas.** Es lo que se guarda en cada cuenta al vencerlos; si la clave
  cambia, ese entrenador vuelve a retar a todos. Moverlo de casilla no la cambia. Sí la cambian:
  meter o quitar un `L.npc` o `L.entrenador` **antes** de él en su diseño (por eso los nuevos van al
  final) y renombrar una instancia en `mundo.json`.
- **Mayab se rearma desde `datos/`**: `node herramientas/mayab.mjs` no necesita la ROM. La ROM solo
  hace falta para extraer de nuevo (un diseño nuevo o cambiado, o para leer la vista que cada
  entrenador tiene en la ROM, que solo se toma al extraer).
- **Los cambios de `servidor/` y de los mapas piden reiniciar el servidor**; los de `publico/`, solo
  recargar la página.
- Lee los avisos que imprime `mayab.mjs` (una especie mal escrita, un gimnasio que no existe, un
  entrenador sin con qué pelear).

## Lo que no hay todavía

- Combates dobles (las parejas de la ROM retan cada una por su lado).
- Lo que dicen los de la ROM después de perder: el extractor solo saca su texto de reto. Se les
  puede poner con `vencido` en una regla.
- Entrenadores que pasean: te ven hacia donde miran después de cada paso tuyo, pero no al moverse.
- Revancha: una vez vencido, no vuelve a pelear.
- Fuera de Mayab (los mapas sueltos de la ROM y Kanto, Johto y Hoenn) los marcados como entrenador solo
  hablan. Para tener entrenadores y líderes propios en esas regiones está el editor (`EDITOR.md`).
