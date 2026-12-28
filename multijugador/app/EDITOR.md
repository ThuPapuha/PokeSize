# Editor de entrenadores (Kanto, Johto y Hoenn)

Una herramienta aparte para armar **tu propia aventura** sobre los mapas ya extraídos de Kanto, Johto y
Hoenn: tú pones a los entrenadores de ruta y a los líderes de gimnasio (dónde están, cómo se ven, hacia
dónde miran, qué dicen y con qué Pokémon pelean). Lo que hagas se guarda en un **proyecto**
(`proyectos/<nombre>.json`) que el servidor del juego carga con `--proyecto`.

Mayab no se toca: sus entrenadores se arman con las reglas de `ENTRENADORES.md`.

## Abrirlo

```powershell
node herramientas/editor/servidor.mjs
```

y abre `http://localhost:7394`. (En la app de Claude también está como vista previa
`quetzal-editor`.) Opciones: `--puerto 7394`. Solo escucha en tu PC: no se puede abrir desde otra
computadora ni desde otra página web.

Necesita `datos/` ya extraído (el paso 1 del README). No lee la ROM.

## Lo básico

1. **Proyecto → Nuevo proyecto**: elige la región de base y un nombre (minúsculas, números y guiones).
   Si se llama como la región (`kanto`, `johto` o `hoenn`), el servidor de esa región lo carga solo
   (ver abajo).
2. **Elige un mapa** en la lista de la izquierda (busca por nombre o número; "Solo mapas con
   entrenadores" deja los que ya tienen alguno tuyo).
3. **+ Entrenador** o **+ Líder** y haz clic en una casilla del mapa donde se pueda caminar.
4. Llena su ficha a la derecha: nombre, cómo se ve, hacia dónde mira, cuántas casillas ve, música, lo
   que dice al retarte y al perder, y su **equipo** (hasta 6, con nivel y hasta 4 movimientos; si no
   le pones movimientos usa los últimos que aprende por nivel). Al ponerlo ya trae un equipo
   sugerido con los Pokémon salvajes de ese mapa, un poco más fuertes; cámbialo a tu gusto.
5. **Guardar** (o Ctrl+S). Abajo a la derecha salen los avisos (alguien sin equipo, una especie que no
   existe, uno parado en una pared…): esos entrenadores no se cargan en el juego hasta que los arregles.

En el mapa: **Elegir / mover** para seleccionar y arrastrar, **R** gira al seleccionado, **Supr** lo
borra, **Esc** suelta la herramienta, **+ / −** acercan. "Lo que ven" pinta las casillas que vigila
cada uno (si sale vacío, mira hacia una pared, un escalón o alguien que le tapa: gíralo o muévelo).
"Dónde no se camina" marca las paredes.

En los textos, una **línea en blanco** pasa a otra página del cuadro de diálogo.

### Entrenadores de ruta

Te ven en línea recta hasta **Ve (casillas)** (de 0 a 8), caminan hacia ti y te retan. Con
**Voltea solo** miran a varios lados por turnos (marca hacia cuáles). Con **Atento** te ven por
cualquier lado, aunque estén volteados: se giran hacia ti y te retan (en el mapa, con **Lo que
ven**, se pintan sus cuatro lados). Una vez vencidos solo dicen su texto de "al perder". En la pelea
sale su dibujo de frente: el de los entrenadores de la ROM con su mismo sprite o el de su clase.

### Líderes de gimnasio

Por defecto **no te ven** (Ve = 0): hay que hablarles. Tienen además:

- **Medalla**: la que dan al vencerlos (por ejemplo `Medalla Roca`). En el juego sale
  "¡TÚ recibió la Medalla Roca! (Llevas N medallas.)".
- **Pide medallas**: cuántas medallas necesitas para que te acepten el reto. Si no las tienes te
  dicen cuántas te faltan.

En el chat del juego, **`/medallas`** dice cuáles llevas.

### Los NPCs que ya trae el mapa

Si haces clic en un personaje de la ROM (los que no son tuyos) puedes **ocultarlo en tu proyecto**,
por ejemplo para quitar a alguien que estorba donde quieres poner a tu líder. No se borra de `datos/`:
solo no aparece cuando juegas con ese proyecto.

## Llenar las rutas de una vez (entrenadores automáticos)

Los proyectos principales de Hoenn, Kanto y Johto ya llevan a los entrenadores de Quetzal, en su sitio y con su equipo
(los de Kanto y Johto los escribe `herramientas/entrenadoresRom.mjs`). Este script no corre sobre ellos: para generar
entrenadores inventados usa otro archivo.

Hoenn, Kanto y Johto tienen muchísimas rutas y cuevas: para no ponerlos uno por uno, un script las llena con
entrenadores **nuevos** (no los de la ROM: nombre, equipo, lo que dicen y dónde se paran salen de aquí) y tú te
encargas de lo importante de tu historia (líderes, villanos, rivales):

```powershell
node herramientas/poblar.mjs hoenn --proyecto proyectos/otro.json
```

(o `kanto`, o `johto`). Escribe en ese archivo (si ya existe, **no toca lo que pusiste tú**). Con las recetas de ahora
salen:

| Región | Cuántos | Dónde | Niveles | Libres para tu historia |
|---|---|---|---|---|
| Hoenn | 111 | Rutas 101-134 a las que se llega a pie, Bosque Petalia, cuevas, Monte Pírico, Calle Victoria | 3 a 50 | pueblos y ciudades, Monte Cenizo, Guarida Magma, lugares de legendarios |
| Kanto | 112 | Rutas 1-25, Bosque Verde, Mt. Moon, Cueva Diglett, Túnel Roca, Calle Victoria | 3 a 45 | pueblos y ciudades, Zona Safari, Islas Espuma, Cueva Celeste |
| Johto | 115 | Rutas 26-48, cuevas, Encinar, Parque Nacional, afuera de las Ruinas Alfa, Ruta Helada, Calle Victoria | 2 a 56 | pueblos y ciudades, torres, Islas Remolino, Guarida Dragón, Lago de la Furia, Pozo Slowpoke, Monte Plateado |

- **Niveles**: los dice la receta de cada región (`herramientas/poblar/hoenn.json`, `kanto.json`, `johto.json`),
  lugar por lugar; salen de los Pokémon salvajes de cada ruta en Quetzal (por eso en Johto las Rutas 26 a 28 son de
  nivel alto). Si tu historia va en otro orden, cambia ahí los niveles y vuelve a correr el script. El más fuerte
  de cada equipo va al nivel más alto del lugar; los primeros llevan 1 o 2 Pokémon y los del final, 4 o 5.
  En cada lugar también puedes poner `"cuantos"` (máximo por mapa) y `"mapas"` (solo esos mapas del lugar).
- **Hacia dónde miran**: como en los juegos, unos miran a varios lados por turnos (más o menos 4 de cada 10) y
  otros son **atentos** (más o menos 1 de cada 4): te ven por cualquier lado y se voltean a retarte. Nunca ven las
  casillas que ve otro, así que no te retan dos a la vez.
- **Equipos**: según su clase (los CAZABICHOS llevan bichos, los MONTAÑEROS roca y tierra, los PESCADORES agua…)
  y los Pokémon salvajes del lugar, de toda la Pokédex de Quetzal (sin legendarios), ya evolucionados según el nivel.
- **Dónde**: en suelo al que se llega caminando, mirando hacia el camino entre las entradas del mapa, repartidos
  y lejos de puertas, carteles y NPCs. El script comprueba que **ninguno tape el paso**. En el agua no pone a
  nadie, así que las rutas de mar casi no llevan.
- **Los entrenadores de la ROM** de esos mapas quedan ocultos en el proyecto (los nuevos los reemplazan). Puedes
  volver a mostrar cualquiera en el editor.
- **Textos, clases y nombres**: son los mismos para las tres regiones y están en `herramientas/poblar/comun.json`
  (`clases`, `generico`, `nombres`, y qué clases salen en cada `ambiente`); `{region}` se cambia por el nombre
  de la región. Si una región trae alguno de esos en su propia receta, gana el suyo.
- Sale siempre igual. Volver a correrlo rehace solo los automáticos (su clave empieza con `auto-`).
- En el editor salen marcados como **Automático**: si les cambias algo (moverlo, su equipo, lo que dicen) pasan a
  ser tuyos y el script ya no los toca.
- Con `--quitar` borra los automáticos (y vuelve a mostrar los de la ROM).

Después de correrlo, **recarga el editor** (si lo tenías abierto, no guardes lo de antes encima) y reinicia el
servidor del juego.

## Gimnasios, Alto Mando, MO y transportes (automáticos)

El mismo `poblar.mjs` arma, si la receta de la región lo trae, una **aventura que se puede jugar de principio a
fin** con entrenadores de relleno (genéricos, para cambiarlos por los tuyos):

- **Gimnasios** (`gimnasios` en la receta: los mapas de cada gimnasio en orden). En cada uno pone al **líder**
  (`auto-gim-<n>`, "LÍDER <CIUDAD>", su "MEDALLA <CIUDAD>" y `requiere` n-1 medallas) lo más adentro que se
  llega, y entrenadores del gimnasio por el camino (los de la ROM que ya estaban, o 3 nuevos si no había). Los
  equipos crecen de gimnasio en gimnasio; los tipos y niveles son de relleno.
- **Alto Mando** (`liga`: el vestíbulo, sus guardias y las salas). En cada sala uno (`auto-liga-1` a `-4`) y el
  **CAMPEÓN** al final; todos piden las 8 medallas y a cada uno hay que ganarle **en orden**. Ganar te lleva a
  la sala siguiente; **perder** te regresa al vestíbulo y la liga empieza otra vez (también si te desconectas a
  media liga). Al ganarle al campeón se avisa a todos y la región queda ganada (`liga` en tu cuenta).
- **Guardias de la liga** (`auto-guardia-<n>`): con 8 medallas te llevan a la primera sala.
- **MO** (`mo` en la receta: cuántas medallas pide cada una). CORTE, GOLPE ROCA y FUERZA quitan árboles y rocas
  unos minutos para todos (hablándoles); SURF deja nadar y CASCADA subir cascadas. Se usan en cuanto tienes
  esas medallas, aunque nadie de tu equipo sepa el movimiento. Los bordillos se saltan (solo hacia el lado al que caen).

  | Región | CORTE | GOLPE ROCA | FUERZA | SURF | CASCADA |
  |---|---|---|---|---|---|
  | Hoenn | 1 | 3 | 4 | 5 | 8 |
  | Kanto | 2 | 6 | 4 | 5 | 7 |
  | Johto | 2 | 1 | 3 | 4 | 8 |
- **Transportes** (`transportes`, `auto-viaje-<n>`): quien te lleva a donde en la ROM se llega con un guion
  (en Hoenn: el barquero de la Ruta 104 a Pueblo Azuliza y de ahí a la Ruta 109, el teleférico del Monte Cenizo y
  el bote de Algaria a Arrecípolis, que pide 7 medallas). Cada uno: `{ nombre, mapa, en: [x, y, dir], s, a:
  [mapa, x, y, dir], requiere, textos, falta, ocultar }`.
- Al final **revisa que se pueda jugar**: con cada número de medallas (y sus MO y transportes) se tiene que llegar
  al líder siguiente y, con 8, a la liga. Si un NPC de la historia de la ROM tapa el camino, oculta a los menos
  posibles; si aun así no se llega, lo dice en un aviso.

Con las recetas de ahora: Hoenn 8 líderes + 34 entrenadores de gimnasio, Kanto 8 + 24, Johto 8 + 21; las tres con
Alto Mando de 5. Limitaciones conocidas: del gimnasio de Petalia solo se usa el primer cuarto (sus puertas
internas las abre un guion de la ROM); en Kanto algunos líderes quedan en una esquina (muévelos en el editor).

## Jugar tus proyectos (un servidor para las tres regiones)

```powershell
node servidor/servidor.mjs --proyecto proyectos/hoenn.json --proyecto proyectos/kanto.json --proyecto proyectos/johto.json --puerto 7395
```

Con varios proyectos (uno por región) es **un solo servidor**: la primera vez que entras con tu cuenta eliges la
región (Hoenn, Kanto o Johto) y empiezas en su pueblo. Después ya no se pregunta, y **no puedes salir de esa
región hasta ganarle a su liga** (lo de cambiar de región después de la liga todavía no está). Los invitados
eligen cada vez que entran. Con un solo `--proyecto` es como antes (una región, sin elegir). La vista previa
`quetzal-regiones` (puerto 7395, cuentas en `cuentas/regiones.json`) ya arranca así.

- Los cambios que guardes en el editor se ven al **reiniciar** el servidor del juego.
- Lo vencido, las medallas, si ya ganaste la liga y **dónde te quedaste** se guardan en cada cuenta, **por
  proyecto**. Los invitados lo pierden al salir.
- `--proyecto` no se carga en Mayab.

### La historia de una región

Si existe `historia/<región>.json` (hoy las tres: [`hoenn.json`](historia/hoenn.json),
[`kanto.json`](historia/kanto.json) y [`johto.json`](historia/johto.json), los guiones de
[`hoenn.md`](historia/hoenn.md), [`kanto.md`](historia/kanto.md) y [`johto.md`](historia/johto.md)), esa región se
juega **con historia**, con el mismo motor que Mayab:

- Con cuenta empiezas despertando en tu cuarto, la profesora te da tu inicial y la historia te dice a dónde ir
  (arriba, con Q). Tu equipo es el que atrapas, con mochila, dinero, tiendas y Centros Pokémon; si te quedas sin
  Pokémon vuelves al último Centro. Los invitados pasean sin historia.
- Los **líderes, la liga, las MO y los transportes siguen siendo los de tu proyecto**: un paso de la historia
  `{ "gimnasio": 2 }` se cumple al tener 2 medallas, y `regalos` dice qué MO (u objeto clave) regala cada
  medalla. Mega, Z, Dinamax y Tera se usan solo con su objeto clave en la mochila (`Z-Power Ring`,
  `Tera Orb`, `Dynamax Band`, `Mega Ring`); cada historia los regala con sus medallas (`regalos`).
- **El personaje del paso que toca te busca:** si su paso no tiene `medalla`, `gimnasio`, `llegar`,
  `encuentro` ni `escena` (y no es una parada de colectivo), cuando te acercas a 5
  pasos o menos sale el «!», camina hasta ti y te habla. Los que dejan de salir (`fin`) se van caminando a la
  puerta o al borde más cercano antes de desaparecer.
- Sus personajes se ponen en los mapas después de los de tu proyecto; `ocultar` quita NPCs de la ROM.
  `pruebas/hoenn.test.mjs`, `kanto.test.mjs` y `johto.test.mjs` revisan que todos queden en suelo libre, que se
  les pueda hablar con las medallas de su capítulo y que no tapen el paso.
- Si mueves o agregas entrenadores en un mapa donde hay personajes de la historia, corre esas pruebas: si uno tuyo
  queda donde estaba uno de la historia, o le tapa el camino, lo dicen.
- Una región sin archivo se juega como antes: equipo libre y sin historia.

## Pintar la Isla Coliseo

En el editor, **Pintar la Isla Coliseo** (arriba, o `http://localhost:7394/isla`) abre el mapa de la isla de los
torneos para pintarlo casilla por casilla con las piezas de su tileset. Son las 827 piezas de la costa que salen en
algún mapa de tu ROM, más las del diseño. La isla empieza con su tierra (pasto con playa), el muelle y la gente
del torneo; lo demás lo pintas tú.

1. **Elige una pieza** en la columna de la izquierda (o **clic derecho** en el mapa para tomar la que hay ahí). Arriba
   salen las que usaste hace poco. Cada pieza dice si **se camina**, si **no se camina** o si es **agua** (se surfea).
2. **Pincel** (B): clic o arrastra. Con **Shift** arrastras un rectángulo.
3. **Paredes** (W): clic en una casilla que se camina la vuelve pared y al revés (solo cambia eso, no el dibujo).
   "Dónde no se camina" las pinta de rojo.
4. **Borrar** (E): la casilla vuelve a como está en el diseño (la tierra, el muelle o el mar). **Ctrl+Z / Ctrl+Y** deshacen y rehacen.
5. **Guardar** (Ctrl+S) lo deja en `herramientas/disenos/isla-coliseo.pintado.json`.
6. **Aplicar al juego** guarda y rehace la isla con tu ROM (`extraer.mjs --solo-coliseo`: la lee donde está, no
   la copia). La ruta de la ROM se pone una vez a la derecha y queda en `herramientas/editor/local.json`. Luego
   **reinicia el servidor del juego**, que lee los mapas al arrancar.

En el mapa se ven los cinco rings: con ⚔, dónde para el servidor a cada peleador; con ⚓, dónde te deja el barco;
y con !, los NPCs del torneo. En verde o azul están bien y en rojo les falta suelo. **Para que se pueda jugar**
lista lo que falta (`revisarIsla.js`, lo mismo que revisan las pruebas):
- suelo donde llega el barco (mientras no lo haya, **el MARINERO de los puertos no sale**);
- suelo donde se para cada peleador;
- una casilla junto a cada NPC para hablarle;
- un camino a pie desde el barco hasta todo eso.

Una esquina amarilla marca lo que falta aplicar al juego. Lo pintado va encima de todo lo del diseño.
Lo que no se cambia aquí: dónde están los rings, la llegada y los NPCs (`herramientas/disenos/coliseo.mjs`).

## Qué guarda un proyecto

`proyectos/<nombre>.json`:

```json
{
  "version": 1,
  "nombre": "hoenn",
  "region": "hoenn",
  "entrenadores": [
    {
      "clave": "ent-…", "tipo": "ruta", "mapa": "0.16", "x": 9, "y": 12,
      "s": 8, "dir": 2, "mov": "quieto", "vista": 4,
      "nombre": "JOVEN", "estilo": "entrenador",
      "reto": ["¡Nuestras miradas se cruzaron! ¡A pelear!"],
      "vencido": ["¡Qué fuerte eres!"],
      "equipo": [{ "especie": 263, "nivel": 4, "movs": [33, 45] }]
    }
  ],
  "ocultos": { "0.16": [2] }
}
```

`s` es la fila de `datos/npcs.png` (el editor te deja elegirlo viendo los sprites), `dir` 1 abajo,
2 arriba, 3 izquierda, 4 derecha. `"enPared": true` deja ponerlo sobre una tarima a la que no se sube (VITO y LETI). Los líderes llevan `"tipo": "lider"`, `"medalla"` y `"requiere"`.
Los del Alto Mando, `"tipo": "liga"`, `"requiere"`, `"antes"` (claves a las que hay que ganarle primero),
`"luego"` y `"salida"` (`{ mapa, x, y, dir }`: a dónde te lleva ganar y perder) y `"campeon": true` el último.
Cada Pokémon del equipo puede traer, además, `"objeto"` (su nombre en inglés: `"Sitrus Berry"`, una megapiedra o un
cristal Z), `"naturaleza"` (0 a 24), `"habilidad"` (0 a 2) y `"truco"` (`"mega"`, `"z"`, `"dinamax"` o `"tera"`:
la mecánica que usa ese Pokémon, el as; con `"mega"`, su `"objeto"` es la megapiedra). Los líderes y la liga pelean más fuerte que los de los caminos: IVs y EVs
según su gimnasio (la liga, al máximo) y medicinas que usan cuando a su Pokémon le queda poca vida.
`node herramientas/dificultad.mjs` les piensa los equipos (movimientos, objeto, naturaleza y as); córrelo otra vez
si vuelves a generar los gimnasios o la liga con `herramientas/liga.mjs`. Cada líder megaevoluciona a uno de los suyos:
cuál, con qué piedra y quién se queda la otra mecánica de su gimnasio está en la tabla `MEGAS` de ese archivo; con
`node herramientas/dificultad.mjs --megas [región]` se ponen solo las Megas, sin tocar lo demás.
Además puede traer `"transportes"` (`{ clave, mapa, x, y, s, dir, nombre, textos, destino, requiere, falta }`),
`"mo"` (`{ "corte": 1, "surf": 5, … }`) y `"liga"` (`{ "salas": [mapas], "salida": { mapa, x, y, dir } }`).
Se puede editar a mano, pero el editor y el servidor revisan todo al abrirlo.

## Cómo está hecho

| Archivo | Qué hace |
|---|---|
| `servidor/proyectos.mjs` | Revisa un proyecto (`limpiarProyecto`) y lo aplica a los mapas (`cargarProyecto`). |
| `servidor/entrenadores.mjs` | Los que te ven, el reto, las medallas y lo vencido por proyecto. |
| `herramientas/editor/servidor.mjs` | El servidor del editor (solo en tu PC; guarda en `proyectos/`). |
| `herramientas/editor/publico/` | La página del editor (`isla.html` e `isla.js`: pintar la Isla Coliseo). |
| `herramientas/disenos/pintado.mjs` | Lo pintado a mano en una isla: lo revisa y el extractor lo pone sobre su diseño. |
| `herramientas/editor/publico/revisarIsla.js` | Lo mínimo para que la isla se juegue (llegada, peleadores, NPCs y caminos). |
| `pruebas/pintado.test.mjs` | Lo que se guarda al pintar, cómo se pone sobre el diseño y lo que deja hacer el editor. |
| `pruebas/proyectos.test.mjs` | Pruebas del proyecto, del reto, de las medallas y del editor. |
| `herramientas/poblar.mjs` | Los entrenadores automáticos (dónde caben, sus equipos y nombres). |
| `herramientas/poblar/` | Las recetas: `comun.json` (clases por ambiente, textos y nombres) y una por región (niveles por lugar, gimnasios, liga, MO, transportes). |
| `herramientas/liga.mjs` | Gimnasios, Alto Mando, guardias y transportes automáticos; revisa que se juegue en orden (`revisarOrden`). |
| `herramientas/dificultad.mjs` | Piensa los equipos de los líderes y la liga: movimientos de su tipo, cobertura, apoyo, naturaleza, objeto y la mecánica del as; y la Mega de cada líder (`MEGAS`, `--megas`). |
| `pruebas/dificultad.test.mjs` | Que esos equipos sean legales y tengan sus ases, y que la IA use bien lo de estado, se cure y remate (sin mirar tu jugada). |
| `pruebas/megas.test.mjs` | Que cada líder use su Mega en la pelea, y las habilidades de esas formas. |
| `herramientas/alcance.mjs` | A dónde se llega caminando, surfeando y en transporte (`recorrerRegion`) y el camino que pide quitar menos NPCs (`caminoMasBarato`). |
| `servidor/mo.mjs` | CORTE, GOLPE ROCA y FUERZA fuera de las peleas, y qué MO puedes usar. |
| `pruebas/poblar.test.mjs` | Que los automáticos pasen la revisión, vean el camino, no tapen el paso ni toquen lo tuyo. |
| `pruebas/liga.test.mjs` | SURF, CASCADA y bordillos; que las tres regiones se jueguen en orden; elegir región, la liga, transportes y MO en el servidor. |
| `servidor/historias.mjs` | La historia de una región (`historia/<región>.json`): la lee y pone a sus personajes en los mapas. |
| `pruebas/hoenn.test.mjs`, `kanto.test.mjs`, `johto.test.mjs` | Que la historia de cada región cuadre con los mapas y el proyecto, y jugar sus partes clave hasta el final. |
