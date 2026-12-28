# Quetzal Online

Un mundo multijugador **en el navegador** hecho con los mapas, sprites, música y sonidos de **tu**
ROM de Pokémon Quetzal. Sin emulador: tú y tus amigos abren un link, crean una cuenta (o entran de
invitados), arman su personaje (uno de los 133 sprites del juego, Potter, Des o Papuha, todos con los colores que quieras, los POKéMON Snivy, Pancham o Scyther, o uno
propio eligiendo peinado, ropa, gorro, lentes y accesorios) y caminan juntos
viendo a los demás con su nombre encima, con la música de cada lugar de fondo. Hay chat.

Es la versión 0.5: **la historia de Mayab se juega completa**, del prólogo al postjuego (16
capítulos, 8 gimnasios, la Liga y la organización criminal Xtabay; ver
[La historia de Mayab](#la-historia-de-mayab)), en 169 mapas. Las 25 ciudades, barrios y sacbés de
Mayab son **mapas nuevos**, armados casilla por casilla con las piezas de la ROM (ver
[Los mapas de Mayab](#los-mapas-de-mayab)); por dentro, las casas, gimnasios y cuevas son los de la ROM, menos el
Palacio de Gobierno y la Casa de Montejo del Centro, que son interiores propios. En la historia hay **mochila y
dinero**, tiendas, Centros Pokémon y entrenadores en los sacbés, gimnasios y cuevas que te ven y
te retan (ver [ENTRENADORES.md](ENTRENADORES.md)). Sin la historia de Mayab se juegan **Kanto, Johto y Hoenn
completas** (las tres regiones clásicas que trae Quetzal: 414, 240 y 435 mapas con todas sus ciudades, rutas,
cuevas e interiores) en **un solo servidor**: al entrar por primera vez eliges región y no sales de ella hasta
ganarle a su liga. Cada una trae (en `proyectos/`, ver [EDITOR.md](EDITOR.md)) los entrenadores de la ROM en sus rutas,
**8 gimnasios con su líder y el Alto Mando**, las **MO** de verdad (SURF, CASCADA, CORTE, GOLPE ROCA y FUERZA, cada una con las medallas que
pide), bordillos que se saltan y quien te lleva a donde en la ROM se llega con un guion (barqueros, teleférico).
**Hoenn, Kanto y Johto tienen historia propia**, completas y jugables con cuenta: «Hoenn en Quetzal»
([historia/hoenn.md](historia/hoenn.md)), «Kanto en Quetzal» ([historia/kanto.md](historia/kanto.md)) y «Johto en Quetzal»
([historia/johto.md](historia/johto.md)), con las escenas, la gente, los objetos y los legendarios de la ROM y el mismo motor que Mayab (inicial, rival, villanos, legendarios, clima, mochila y Centros; ver [Las historias de Hoenn, Kanto y Johto](#las-historias-de-hoenn-kanto-y-johto)). Están los **NPCs** del juego con sus sprites: pasean, se giran y te hablan con sus
textos de la ROM; los carteles y letreros también se leen. En la hierba alta de cada ruta salen sus
Pokémon salvajes de verdad (su tabla de encuentros de la ROM), puedes retar a otro jugador, y los
demás ven «⚔ Peleando» sobre tu cabeza y pueden entrar a mirar. Están todos los Pokémon de Quetzal
(1371 elegibles, con sus formas), sus movimientos y las mecánicas especiales: megaevolución,
movimientos Z, Dinamax/Gigamax y teracristalización.

> **Solo para uso privado** (tú y tus amigos). Los gráficos son de Nintendo/Game Freak y de los
> creadores de Quetzal. No publiques la carpeta `datos/` ni la subas a un repositorio público.

## Qué necesitas

- **Node.js 22 o más nuevo** (en tu PC está la 24). No hace falta instalar nada con `npm`: no usa
  librerías externas.
- Tu ROM de Pokémon Quetzal (Alpha 9 en español). **Solo la lee**: no la copia ni la modifica.
- Un navegador moderno (Chrome, Edge, Firefox).

## Cómo arrancarlo

En una terminal, dentro de esta carpeta (`quetzal-multi\app`):

1. **Saca los mapas, sprites y audio de tu ROM** (la primera vez, si cambias de ROM o si
   actualizas la app):

   ```powershell
   node herramientas/extraer.mjs "C:\ruta\a\PokemonQuetzalSpanishAlpha9v1.gba"
   ```

   Crea `datos/` con Ciudad Petalia (0.0), Villa Raíz (0.9), Pueblo Escaso (0.10) y las Rutas
   101 a 104 (0.16 a 0.19), los 133 personajes que caminan (más Potter, Des y Papuha), la música de esos mapas y algunos
   efectos de sonido. Para sacar otros mapas, ponlos al final: `... .gba 0.0 0.9 0.16` (su música
   sale sola). De cada uno salen también los **interiores** a los que se entra por sus puertas
   (casas, Centro Pokémon y su segundo piso, tienda, gimnasio, laboratorio): con los 7 de siempre
   son 26 mapas. De cada mapa salen además sus **NPCs** (dónde están, cómo se mueven, su sprite en
   `datos/npcs.png` y lo que dicen), sus **carteles** y con qué mapas se conecta por los bordes.
   Para rehacer solo los mapas, su música, los personajes y los NPCs (sin tocar el combate, con el
   servidor andando), agrega `--solo-mapas`.
   De cada mapa salen también las casillas de las **MO**: el agua donde se surfea (y el suelo seco de
   elevación 1 que no lo es), las cascadas, los bordillos y hacia dónde se saltan, y los árboles y rocas
   que se quitan con CORTE, GOLPE ROCA o FUERZA; y el POKéMON de SURF (`datos/interfaz/surf.png`; ya no se dibuja: ver «Cómo se ve»). Para
   rehacer solo eso en los mapas ya extraídos, agrega `--solo-mo`.
   También saca los **POKéMON que te siguen al caminar** (`datos/seguidores/`, ver «Cómo se ve»); para
   rehacer solo eso (con el servidor andando), agrega `--solo-seguidores`.
   La **Isla Coliseo** se diseña en `herramientas/disenos/coliseo.mjs`; para rehacer solo ella, `--solo-coliseo`.
   Y los **shiny**: el frente y la espalda de pelea con la paleta shiny de la ROM (`datos/pokemon-shiny/`, 1528)
   y la versión shiny de cada seguidor (`datos/seguidores/<n>s.png`). Para rehacer solo eso, `--solo-shiny`.

   Además saca **completas Kanto, Johto y Hoenn** (`herramientas/regiones.mjs`): cada una se recorre
   desde su pueblo de inicio (Pueblo Paleta 37.57, Pueblo Primavera 34.123, Villa Raíz 0.9) por sus bordes,
   el buceo y todas sus puertas, sin salir de sus grupos de mapas (Kanto 36-39, Johto 34-35, Hoenn 0-33).
   Las Islas Sete van en Kanto (se llega en barco, así que se dicen aparte: `porGuion`). Cada mapa dice su región en su JSON
   (`region`) y en `indice.json` (con `regiones`: nombre, inicio y cuántos mapas); las puertas que
   llevan a otra región (el tren magnético de Azafrán a Trigal) quedan cerradas. Los nombres de Johto salen
   de su propia tabla de lugares, y los tilesets de Kanto y Johto (de Rojo Fuego: 640 tiles, 640 bloques
   y 7 paletas en el primario, no 512/512/6) se reconocen solos. Mayab no cambia: se sigue armando solo
   con sus mapas de siempre (`indice.mapasMayab`).

   También saca lo de las peleas: especies (estadísticas, tipos, habilidades, formas), 848
   movimientos con su nombre en español, qué aprende cada uno, habilidades, objetos, sprites de
   frente y de espalda, iconos y las tablas de encuentros. La hierba alta de cada ruta usa la tabla
   de encuentros de esa ruta. De cada especie salen también los EV que da al vencerla, su curva de
   experiencia, su proporción de sexo y sus evoluciones; y los **iconos de los objetos** (840, en
   `datos/interfaz/objetos.png`) para la mochila y los botones del menú.
   Para rehacer solo los datos de combate, los iconos y la ventana de pelea (sin tocar mapas, sprites
   ni música, con el servidor andando), agrega `--solo-combate`.

   Y saca los **gritos** de los Pokémon (`datos/audio/gritos/`, 872 sonidos de la ROM; las megas y otras formas con
   grito propio usan el suyo, las demás el de su especie): la ROM los guarda con la compresión propia de Quetzal, que
   `herramientas/gritos.mjs` descomprime. La ROM no trae los de Kanto y Johto (los toca con un sintetizador al estilo
   de Game Boy) ni los de Rowlet, Sobble y Yamper: esos 251 se bajan de internet, de pokeemerald-expansion, con
   `node herramientas/gritosRed.mjs` (quedan en `datos/audio/gritos-red/` y se juntan solos al volver a extraer).
   Suenan al salir cada Pokémon a la pelea, al debilitarse, al ver un inicial y en los movimientos que los usan
   (Gruñido, Rugido, Vozarrón...), con los modos del juego (tono, coro, al revés, cuánto duran). Para rehacer solo
   los gritos, agrega `--solo-gritos`. Para rehacer solo la música y los efectos (las mismas canciones en el mismo
   orden, así `muestras.bin` no cambia, más los efectos que falten), agrega `--solo-audio`.

   **Las historias de Hoenn, Kanto y Johto** (sus escenas, la gente, los entrenadores, los objetos...) se arman aparte, con
   los mapas ya hechos. La primera vez, y cada vez que actualices la app con `datos/` ya hecho, corre esto (un minuto):

   ```powershell
   node herramientas/ponerAlDia.mjs "C:\ruta\a\PokemonQuetzalSpanishAlpha9v1.gba"
   ```

   Corre en orden `spritesHistoria`, `extraer --solo-combate`, `--solo-seguidores` y `--solo-cambiados`, `detalles`,
   `cinematicas`, `gente`, `entrenadoresRom`, `hallazgos` y `extraer --solo-audio`. El orden importa (cada uno usa lo del
   anterior): si vuelves a sacar los mapas, córrelo otra vez. `entrenadoresRom` escribe en `proyectos/kanto.json` y
   `proyectos/johto.json`. Si `cinematicas` avisa de «gráficos sin sprite», agrégalos a `graficos` en
   `historia/<región>-cinematicas.json` y vuelve a correrlo.

2. **Enciende el servidor:**

   ```powershell
   node servidor/servidor.mjs
   ```

   Muestra las direcciones para entrar. Opciones:

   | Opción | Para qué | Por defecto |
   |---|---|---|
   | `--clave secreto` | pedir contraseña para entrar | sin contraseña |
   | `--mapa 37.57` | empezar en otro mapa (debe estar extraído); uno de Kanto (37.57), Johto (34.123) o Hoenn (0.9) = esa región sin historia (las historias de las regiones van con `--proyecto`) | el inicio de Mayab (con la historia) |
   | `--puerto 7380` | otro puerto | `7380` |
   | `--max 10` | máximo de jugadores (1 a 50) | `10` |
   | `--host 127.0.0.1` | solo esta PC (para probar sin que entren tus amigos) | todas las redes |
   | `--cuentas prueba.json` | otro archivo de cuentas (un servidor de prueba que no toque las de verdad) | `cuentas/cuentas.json` |
   | `--admin otro.json` | otro archivo de admins (quién puede usar el panel de admin y la probabilidad de los shiny) | `admin.json` junto al de cuentas |
   | `--proyecto proyectos/hoenn.json` | carga una región con tus entrenadores, gimnasios, liga, MO y transportes (ver `EDITOR.md`). Se repite, uno por región: `--proyecto proyectos/hoenn.json --proyecto proyectos/kanto.json --proyecto proyectos/johto.json` es un solo servidor donde cada quien elige su región (sin `--mapa` empieza en la del primero) | sin proyecto (ahí los entrenadores solo hablan) |

   Si quieres contraseña sin escribirla en la línea de comandos, ponla en la variable
   `QUETZAL_CLAVE` antes de encenderlo. Esa es la contraseña **del servidor** (la misma para
   todos); cada cuenta tiene además la suya.

   Las **cuentas** se guardan en `cuentas/cuentas.json` (se crea solo; no se sirve por la red ni va a
   git). Para borrar una, apaga el servidor y quita su entrada de ese archivo.

3. **Entra:** abre `http://localhost:7380` en tu navegador. Tus amigos usan la dirección
   `http://TU-IP:7380` que muestra el servidor (por Radmin VPN la tuya es `26.171.208.13`).
   La primera vez, Windows puede preguntar si deja a Node usar la red: acepta para **redes privadas**.

## Controles

| Tecla | Acción |
|---|---|
| Flechas o WASD | Caminar (un toque solo gira, como en el juego) |
| Arriba contra una puerta | Entrar; para salir, abajo sobre la alfombra. Las escaleras se usan con solo pisarlas |
| Z o Espacio | Hablar con quien tengas enfrente (también detrás de un mostrador) o leer un cartel |
| Z, Espacio, X o Enter | Con el cuadro de texto abierto: seguir |
| Flechas y Z · X | Cuando la historia te da a elegir (tu inicial, a dónde va el colectivo): mover y escoger · salir |
| Q | Minimizar o restaurar la historia. El navegador recuerda tu preferencia. |
| H | Abrir o cerrar **Pokémon de la zona** (también con el botón de arriba a la derecha) |
| Shift o X | Empezar o dejar de correr (un toque; en el celular, el botón **Correr**) |
| T o Enter | Abrir el chat; Enter manda, Esc cancela |
| M | Quitar o poner el sonido (se recuerda) |
| E | Abrir tu equipo (también con clic en tu equipo de la izquierda o en el botón de la Poké Ball) |
| B | Abrir la mochila (en la historia, con cuenta): usar, dar o tirar objetos y ver tu dinero |
| R | Retar al jugador más cercano (a 4 casillas o menos); el otro acepta con Y o rechaza con N |
| V, o clic en «⚔ Peleando» | Mirar la pelea de alguien (hasta 8 por pelea); Esc para dejar de mirar |
| WASD o flechas, Z/Enter/Espacio, X/Esc | En una pelea, la mochila y las tiendas: mover el cursor, aceptar o pasar el texto, volver atrás (también con clic) |
| E | En una pelea, en Luchar: activar Mega, Z, Dinamax o Tera (cambia entre las que se puedan; el botón lleva una «E») |
| 1 a 4 | En una pelea, en Luchar: elegir ese movimiento |
| + y − | Acercar o alejar la vista (se recuerda) |
| F | Pantalla completa (Esc para salir) |
| O · P · G · C · L | Abrir o cerrar **Ajustes**, **Pokédex**, **Mapa**, **Comercio** o **Amigos** (también con los botones de abajo a la derecha, que llevan su tecla); Esc cierra |
| J | Abrir o cerrar el **Coliseo**: la llave del torneo en vivo, inscribirte y el salón de campeones |
| K | Solo admins: abrir o cerrar el **panel de admin** |
| I | **Cambiar personaje**: guarda, sale del mapa y vuelve a la pantalla del principio |

Puedes abrir varias ventanas a la vez. Arrastra la barra de título con el ratón o el dedo. Al pulsar una ventana pasa delante. El botón **−** la pliega y **×** la cierra. El navegador guarda la posición de cada una. **Esc** actúa sobre la que está delante. **WASD** y las **flechas** mueven el panel activo (la mochila, la tienda...); toca el mapa para volver a caminar con los menús abiertos. Al escribir en un campo, el personaje se queda quieto.

Tu pelea (con un salvaje, un entrenador u otro jugador) no se puede minimizar ni cerrar hasta que termine. Mientras dura no caminas (el servidor tampoco te deja) y las teclas van a la pelea aunque toques el mapa. Mirando la de otros sí puedes caminar. Los torneos mantienen a los participantes en su ring.

El juego llena toda la ventana: no se estira la pantalla del GBA, se ve **más mapa** cuanto más
grande sea la ventana, siempre con pixeles enteros. Sin zoom se ven unas 17 casillas de alto
(30 × 16 en una pantalla de 1920 × 1080); con − se ve más, hasta donde llegan las imágenes del mapa.

### El menú: cuentas y personaje

- **Crear cuenta:** nombre (hasta 16 letras o números), contraseña (de 6 a 64 caracteres, dos
  veces) y tu personaje. El nombre queda reservado: nadie más puede usarlo, ni de invitado.
- **Entrar:** nombre y contraseña. Tu personaje viene de la cuenta; si lo cambias en el menú antes
  de entrar, el nuevo queda guardado.
- **Invitado:** solo un nombre (que no sea de una cuenta). Tu personaje queda en este navegador.
- Al entrar con cuenta, el navegador guarda un **pase** (no la contraseña): la próxima vez sale
  «Hola de nuevo» y entras con **Jugar**. Dura 30 días; **Usar otra cuenta** lo olvida.
- **Personaje:** haz clic en uno de la lista (o en **Al azar**); a la izquierda lo ves caminando.
  Busca por nombre o número en **Del juego**. Intro elige el primer resultado, Esc limpia el filtro y **Al azar** elige entre las coincidencias.
  Primero van el chico y la chica de Quetzal, **Papuha** (camiseta roja y mochila verde), **Des** (gorro blanco de orejas largas) y **Potter** (el de la foto: pelo largo, bandana ninja,
  lentes redondos y sudadera con estampado manga, dibujado sobre el chico con sus 18 cuadros, así que
  también corre; sus colores se cambian por partes: piel, bandana y pantalón, pelo, sudadera), y los POKéMON
  **Snivy**, **Pancham** y **Scyther** (sin colores: se ven con su hoja de seguidor en el mapa y con su dibujo de combate al entrar a pelear); después
  los que tienen nombre: **Red** y **Leaf**
  (Kanto), **Brendan** y **May** (Hoenn) y la **Enfermera Joy** (dos versiones). Son los únicos
  protagonistas de otras generaciones que Quetzal trae para caminar; de Johto, Sinnoh o Teselia no
  hay sprites en la ROM.
  Abajo, en **Colores**, hay un selector por cada parte del sprite (piel, ropa, pelo, mochila…):
  el color que elijas se aplica con sus sombras. **Colores al azar** prueba combinaciones y
  **Originales** los deja como en el juego. Los demás te ven con tus colores.
- **Crea el tuyo:** la otra pestaña arma un personaje por partes: piel, ojos, pelo (corto,
  alborotado, largo, coletas, cola de caballo, rapado, chongo, afro, cresta, trenza), arriba (playera,
  sudadera, chaqueta, guayabera, huipil, sin mangas), abajo (pantalón, short, falda, falda larga),
  zapatos, gorro (gorra, de lana, pañuelo, sombrero, diadema, moño), lentes (claros, de sol o
  redondos) y accesorio (mochila, bufanda, collar, morral). Cada parte se cambia con ◀ ▶ y tiene su color. **Todo al
  azar** prueba combinaciones. Estas piezas no vienen de la ROM: están dibujadas en
  `publico/vestuario.js` al estilo del GBA (16×32, con sus sombras y contorno), y también corren.
- El chico, la chica, Potter, Des, Papuha y los personajes propios son los que tienen animación de correr; los demás
  caminan más rápido cuando corres. En el agua también se corre: con SURF vas el doble de rápido (7.5 casillas por segundo).
- En el agua solo se ve un **WAILMER** y en BICI un **SUICUNE**, sin nadie encima (`especieDe` en `juego.js`, con las hojas de los seguidores).

Mientras escribes en el chat, el personaje no se mueve. Si se cae la conexión, la página se
reconecta sola (con cuenta, usando el pase).

### Cómo se ve

- Las ventanas (menú, pelea, equipo, retos, chat) usan los **marcos de ventana de la ROM**: los
  mismos 20 que se eligen en Opciones > Marco. En el menú, abajo, **Marco de ventana ◀ ▶** los
  cambia; se guarda en el navegador.
- Detrás del menú se ve el mapa de la ciudad con sus NPCs, moviéndose despacio.
- El título, el cartel con el nombre del lugar (baja desde arriba al cambiar de mapa), los avisos y
  los nombres sobre los jugadores van con **las letras del juego** y el marco elegido.
- Ya no hay contador de conectados en pantalla. El nombre de otro jugador desaparece en cuanto sale
  de tu pantalla.
- **Las casillas se mueven como en el juego:** el agua, las flores, las cascadas, la lava, la arena que
  sopla... Los cuadros y su ritmo no se adivinan: `herramientas/thumb.mjs` (un intérprete de Thumb) corre las
  funciones de animación de cada tileset de la ROM y `herramientas/tilesAnim.mjs` / `animMapas.mjs` guardan qué
  casillas cambian y cuándo (`datos/mapas/<id>-anim.*`); el navegador las pinta con `publico/tilesAnimados.js`.
- **Efectos del campo** (`publico/efectos.js`, con los sprites y los tiempos de la ROM que saca
  `herramientas/efectosCampo.mjs`): la hierba alta que se mueve al entrar en ella, el polvo al caer de un
  bordillo (o la hierba que salta si caes en ella), las huellas en la arena que parpadean y se borran, la
  salpicadura al pisar un charco y la sombra mientras saltas.
- **Clima** (`publico/clima.js`): lluvia, diluvio, tormenta, nieve, ceniza, arena, niebla, sombra, sequía y
  bajo el agua, con el clima que trae cada mapa de la ROM o el que le pone la historia (en Kanto la ceniza, la
  tormenta y la nieve se van cuando liberas a cada pájaro).
- **Tu POKéMON te sigue** (como en HeartGold): camina detrás de ti por donde pasaste, a una casilla (los
  grandes, de sprite de 64 × 64 como Wailord o Steelix, a dos, para que no se te encimen) y a tu paso (caminando
  o corriendo), con un saltito en cada paso; brinca los bordillos contigo y mueve la hierba alta. Si te
  regresas te espera, y si te paras en su casilla se cambia a la que dejaste. Quieto también se mueve, con
  los tiempos de la ROM. Los sprites chiquitos son los de Quetzal: uno para cada especie de la Pokédex nacional,
  las formas de Alola y Galar y los iniciales de Quetzal (las demás formas usan el de su especie normal); los saca
  `herramientas/seguidores.mjs` del formato comprimido propio de Quetzal («FFP2»). Te sigue el primero de tu
  equipo; en la ventana del equipo (E), **Que me siga** elige a otro y **Que no me siga** lo guarda en su POKé
  BALL. Con cuenta queda guardado. Los demás jugadores lo ven. Debilitado, surfeando o en el agua va en su ball;
  al cruzar una puerta vuelve a ella y sale al dar el siguiente paso. 239 de esas hojas (Snivy, Sliggoo de Hisui, Absol...) traen en
  la ROM las espaldas donde va el lado, y miraban mal al caminar: su lista está en `VOLTEADOS` (`seguidores.js`).

## Peleas

- **Tu equipo:** al entrar tienes uno de prueba a nivel 50 (Venusaur con Venusaurita, Charizard,
  Pikachu, Garchomp con Dracostal Z, Lapras y Lucario). Con **E** lo cambias: hasta 6 Pokémon, con
  nivel, habilidad, objeto, teratipo, **naturaleza**, **IV** (0-31) y **EV** (hasta 252 por
  característica y 510 en total). La ventana es como la pantalla de equipo del juego: tus seis a la
  izquierda (icono, nivel y PS) y la ficha del elegido en pestañas, con sus características reales
  (fórmula del juego) y la barra de experiencia. Lo que cambias se guarda solo. El servidor revisa
  todo; si algo no vale te dice qué. El equipo se guarda en tu navegador y se manda solo al entrar.
- **Movimientos como en el juego** (`publico/movimientos.js`, lo comparten el servidor y la página):
  un Pokémon solo puede tener los que su especie (o las anteriores de su línea) aprende **por nivel
  hasta el nivel que tiene** —se recuerdan cuando quieras, como con el recordador— y los de las
  **MT y MO** compatibles (las 58 de la ROM; en la historia, solo las que tienes en la mochila; de
  invitado, todas). Lo que la ROM dice que aprende por tutor o crianza no se puede elegir. La
  pestaña «Movimientos» solo ofrece los que valen, dice de dónde sale cada uno (nivel o MT) y enseña
  lo que viene al subir de nivel. **Al pasar el ratón por un movimiento** (o con el elegido) sale su
  ficha: tipo, clase, potencia, precisión, PP, prioridad, si hace contacto y **su descripción de la
  ROM**. En la pelea, al elegir movimiento, la línea de abajo de la pantalla dice lo mismo del que
  señalas. Las MT no se gastan: cada líder regala la suya al darte la
  medalla, las tiendas venden más según tus medallas y se usan desde la mochila o desde esa pestaña.
  Los equipos guardados de antes con movimientos imposibles se arreglan solos una vez.
- **Crecer:** al vencer a un salvaje, tu equipo gana experiencia (fórmula escalada de la 5.ª
  generación). Los que no pelearon reciben la mitad de experiencia. Solo los que participaron
  contra el rival derrotado reciben sus EV y los adicionales de sus objetos. Al subir de nivel, el Pokémon
  aprende los movimientos de ese nivel (si ya sabe 4, te avisa para cambiarlos en el editor) y
  puede evolucionar por nivel: al terminar la pelea (o con un Caramelo Raro) se te pregunta, **Z** lo deja y **X** lo
  cancela, y si cancelas se vuelve a preguntar al subir otro nivel; con una Piedra Eterna no se pregunta
  (`servidor/evoluciones.mjs`, `publico/evolucion.js`). Valen **todas las formas de evolucionar de la ROM**: por nivel, según el
  sexo, la naturaleza o sus características, sabiendo un movimiento, con cierto POKéMON o tipo en el equipo, donde llueve o hay
  niebla (el clima del mapa, también el que pone la historia) y llevando un objeto. Los objetos que evolucionan se usan
  desde la mochila (también los que en el juego hay que llevar puestos, que aquí no todos se pueden equipar) y se venden en
  Portual, Trigal y Azulona; los pergaminos de KUBFU los da el REY DEL KÁRATE del Monte Mortero y no se gastan. NINCADA
  deja además un SHEDINJA. DIPPLIN, a quien aquí nadie le enseña Bramido Dragón, evoluciona desde el nivel 40. Intercambiar evoluciona a los que evolucionan por
  intercambio (con su objeto o por su pareja, si lo piden). Solo faltan GRENINJA con Fuerte Afecto y FLOETTE eterna, que en la ROM
  dependen del protagonista que elegiste. La Pokédex dice cómo evoluciona cada uno. Todo lo hace el servidor y te manda el equipo nuevo.
- **Salvajes:** en la hierba alta de las rutas, cada paso puede sacar uno con la tasa y la tabla de
  encuentros de esa ruta en la ROM (las mismas especies y probabilidades que en el juego), a un
  nivel parecido al de tu primer Pokémon. Tras una pelea tienes 4 pasos tranquilos. Antes de que se
  abra la pelea sale el **¡!** sobre tu cabeza (con su sonido, el mismo de cuando te ve un entrenador).
  No es al azar: cada mapa con hierba tiene sus 12 ranuras `[nivel mínimo, máximo, especie]`, que salen con
  20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1 y 1 %, y por paso sale uno con `tasa × 16` de 2880 (tasa 20: 11 %).
  Muchas ranuras de la ROM traen un solo nivel: se abren a cinco (de nivel 2, salen de 1 a 5; de 20, de 18 a 22; `rangoNivel`).
  En la historia salen a los niveles de la tabla; fuera de ella, los que saldrían por debajo de tu primer
  Pokémon salen a su nivel ±2. Las reglas están en `publico/reglas.js` (las usan el servidor y el panel).
- **Pokémon de la zona (H):** el botón de arriba a la derecha (una Safari Ball) abre lo que sale en la
  hierba del mapa donde estás, del más común al más raro: icono, tipos, niveles a los que te pueden salir
  (con la regla de arriba) y probabilidad, con la marca de la Pokédex si ya lo viste o atrapaste. Los
  que nunca te han salido (no están vistos en tu Pokédex) son un **«?»**: sin nombre, icono ni tipos, solo
  su nivel y cuánto sale; se descubren cuando te salen en la hierba. Si cambias de mapa con el panel
  abierto, se actualiza. Se esconde con el cuadro de texto, como la barra.
- **Contra otro jugador:** acércate y pulsa **R**. Cada uno tiene 2 minutos por turno; si se acaba
  el tiempo se elige solo. Si alguien se desconecta o se rinde, gana el otro.
- **La ventana de pelea** se abre encima del mapa y es la pantalla del juego: el fondo del
  terreno, las cajas de PS (nombre, «Nv», barra verde/amarilla/roja, iconos de estado), el cuadro de
  texto, los menús LUCHA / MOCHILA / POKéMON / HUIR y la lista de movimientos con PP y tipo, todo
  con los gráficos y las letras sacados de la ROM. Contra otro jugador, HUIR es Rendirse (pide SÍ/NO).
- **En la historia** el equipo no se elige: es el que atrapas (ver
  [La historia de Mayab](#la-historia-de-mayab)), y además de salvajes hay entrenadores con equipo
  fijo, cada clase con su música del juego.
- **Mochila** (las balls solo contra salvajes): Poké, Super, Ultra, Master, Veloz, Turno, Malla y
  Ocaso Ball, y Poción, Superpoción, Hiperpoción, Poción Máxima, Restaurar Todo, Cura Total, Revivir
  y Revivir Máximo, con sus iconos de la ROM. En la historia usas lo que llevas en tu mochila (se
  gasta); los invitados y los retos entre jugadores tienen de todo sin límite. La captura usa la fórmula del juego (vida que le queda, estado,
  ratio de captura de la especie y la ball). **La animación es la del juego**, corrida con su propio
  código (`AnimTask_ThrowBall` y compañía, del motor traducido): la ball que usaste vuela en arco, se abre
  con su destello y sus partículas, el Pokémon se tiñe del color de esa ball y entra encogiéndose, la ball
  cae rebotando, se sacude una vez por cada sacudida que sacó la fórmula (0 a 3) y o se abre y el Pokémon
  sale, o hace clic, se oscurece con sus tres estrellitas y suena la fanfarria de «¡atrapado!» seguida de
  su música, con los sonidos del juego en cada paso. Lo que atrapas entra a tu equipo si hay hueco y a
  tu Pokédex.
- **Mega, Z, Dinamax/Gigamax y Tera:** en Luchar aparece el botón del juego cuando tu Pokémon puede
  usar una; **E** la activa (cada una una vez por pelea). **Se desbloquean con la historia**, cada
  una con su objeto clave (bolsillo de objetos clave, nombres de la ROM): la Superpulsera Z con la
  5.ª medalla, el Orbe Teracristal con la 6.ª, la Maximuñequera con la 7.ª y el Megaaro con la 8.ª
  (los dan los líderes en Mayab y llegan con esas medallas en Hoenn). Sin el objeto, el servidor no
  te la ofrece ni te la acepta (`servidor/trucos.mjs`). En las regiones sin historia cuentan tus
  medallas; los invitados y los retos de invitados tienen las cuatro. Los rivales de la historia sí
  las usan desde antes. Las cuentas que ya habían pasado esos gimnasios reciben el objeto al entrar.
  **Los 24 líderes de Hoenn, Kanto y Johto megaevolucionan** a uno de los suyos desde el primer gimnasio: es
  el último que sacan. Las piedras son las que les da la ROM (en los dos primeros gimnasios, las de su equipo
  difícil o su revancha), menos las de PEGASO y DÉBORA. Los de la 5.ª, 6.ª y 7.ª medalla usan además la mecánica
  que dan (tabla `MEGAS` de `herramientas/dificultad.mjs`).
- **Lanzar la Poké Ball** (`publico/lanzamiento.js`): al empezar tu pelea entra desde la derecha
  tu personaje de espaldas si tiene dibujo grande: el chico y la chica de la ROM tal cual vienen en el juego, y
  **Potter**, **Des** y **Papuha** con sus dibujos (`arte/`), y Snivy, Pancham y Scyther con el suyo de combate; los demás personajes usan el del chico. Al sacar a tu Pokémon hace su animación de lanzar de la ROM (sus 4 cuadros
  con los tiempos de la tabla de animaciones) mientras se va por la izquierda; la Poké Ball sale de
  su mano a los 31 cuadros, vuela en arco y sale tu Pokémon, con los mismos tiempos que el código de
  Quetzal. Al cambiar de Pokémon solo vuela la Poké Ball. **El entrenador que te reta** (uno del
  camino, un líder o un rival de la historia) entra de frente desde la izquierda mientras salen sus
  textos; al sacar a su Pokémon se va por la derecha (35 cuadros) y su Poké Ball se abre donde va su
  Pokémon a los 15, como en el juego. Su dibujo es uno de los 131 de la ROM (`herramientas/rivales.mjs`):
  el que usan los entrenadores de la ROM con su mismo sprite, si no el de su clase (NIÑA, MONTAÑERO...),
  si no uno genérico. Cuando te reta **otro jugador**, lo ves de frente igual si su personaje tiene dibujo
  grande (el chico, la chica, Potter, Des o Papuha; `porPersonaje` en `rivales.json`). Los salvajes aparecen sin más. Los Pokémon no se mueven solos: la ROM trae un
  solo dibujo por especie.
- **Espacio (o Z, Enter, clic) en la pelea solo adelanta textos:** termina de escribir el texto o pasa al
  siguiente (pasarlo suena, como en el juego; también en los diálogos del mapa). Las animaciones (entrar los entrenadores, lanzar, los movimientos, la barra de PS) siempre se ven
  enteras y el texto siguiente las espera; como en el juego, el primer texto sale cuando los entrenadores ya
  llegaron a su sitio.
- **Animaciones del juego:** el terreno, los Pokémon y las animaciones los dibuja el código de
  combate de pokeemerald-expansion 1.13.2 (la base de Quetzal) traducido a JavaScript, corriendo
  sobre una memoria como la del GBA con los guiones, gráficos y paletas de tu ROM. Así salen como en
  Quetzal los ataques (también Surf, Puño Fuego, los Z y los Maximovimientos) y además:
  - subir o bajar características (una sola animación si suben varias, como Danza Dragón);
  - los estados al ponerse y al hacer efecto (quemadura, veneno, sueño, congelación, parálisis,
    confusión) y Drenadoras;
  - el clima al empezar y al final de cada turno (lluvia, sol, arena, granizo, nieve);
  - megaevolución, regresión primigenia, Ultraexplosión, Teracristalización y Gigamax/Dinamax, que
    cambian el sprite a mitad de la animación;
  - volver a la Poké Ball al cambiar de Pokémon.

  Si faltan `datos/anim/motor.js` o `datos/anim/rom.bin`, la ventana usa las animaciones
  aproximadas de `animacion.js`.
- **Mirar:** los que pelean llevan «⚔ Peleando» encima. Con **V** o clic en esa etiqueta ves la
  pelea en vivo desde el lado de ese jugador; mientras peleas o miras, no te mueves.
- **Qué incluye el motor:** fórmula de daño moderna, tabla de tipos de 18 tipos, críticos, estados,
  confusión, cambios de características, clima, terrenos, pantallas, trampas de entrada, movimientos
  de dos turnos y de varios golpes, las habilidades y objetos más comunes (con las de las Megas de los
  líderes: Amor Filial, Piel Dragontina, Turbotaladro, Aura Protectora, Salpicante, Revés, Sombra Trampa...),
  megaevolución (también regresión primigenia y Ultraexplosión), movimientos Z (incluidos los exclusivos), Dinamax con
  Maximovimientos y Gigamax, y teracristalización. Los efectos raros que todavía no están hacen
  el daño normal sin el extra. También hay **dobles**: al retar a otro jugador y contra las parejas de las rutas (GEMELAS,
  PAREJA...) si llevas dos POKéMON en pie.

## El menú de abajo a la derecha (MMO)

Cinco botones con iconos de objetos de la ROM (la Tele Enseña, el Poké Radar, el Mapa, el Cordón
Unión y el Memorín) abren ventanas con el marco que elegiste:

- **Ajustes (O):** como la pantalla de OPCIONES del juego (marco y letras de la ROM): volumen de
  la música y de los efectos (barras de 0 a 10, se guardan en el navegador), sonido sí o no, marco
  de ventana, nombres sobre los jugadores, acercar o alejar y pantalla completa; flechas arriba y
  abajo eligen, izquierda y derecha cambian (o clic en el valor). Abajo, la lista de controles.
- **Pokédex (P):** los vistos y atrapados de tu cuenta (se guardan en el servidor), con búsqueda y
  filtro. De los que ya viste sale **«Dónde vive»**: cada lugar con hierba de Mayab, Hoenn, Johto y
  Kanto donde sale (o una de sus formas), con sus niveles y su probabilidad, y el lugar donde estás
  resaltado; si no sale en ninguno, lo dice. Sale de `datos/habitat.json`, que arma
  `herramientas/habitat.mjs` con las tablas de los mapas (lo corren el extractor y `mayab.mjs`). De los
  atrapados ves además características base, EV que dan, ratio de captura, crecimiento, sexo,
  habilidades y de quién y a quién evolucionan.
- **Mapa (G):** solo el mapa de la región de Mayab, hecho con las piezas del mapa del PokéNav de la
  ROM: la cabeza de tu personaje (con tu ropa y tus colores) está donde estás; a los demás jugadores
  no se les ve. Al pasar el ratón por un pueblo sale el cursor del juego y, en la ventana de abajo,
  su nombre. En Hoenn, Kanto y Johto, desde aquí se usa **VUELO** (ver «Las historias»). El capítulo y las medallas van en el
  objetivo de arriba a la derecha (**Q**).
- **Comercio (C):** un **tablón en medio de la pantalla** (`publico/mercado.js`, `servidor/mercado.mjs`).
  Publicas una oferta con lo que das (hasta 3 Pokémon de tu equipo o tu caja, hasta 4 objetos de tu mochila y
  dinero del juego) y lo que pides a cambio (Pokémon por especie y nivel mínimo, objetos y dinero). Cualquiera
  que tenga lo que pides la acepta, aunque tú no estés conectado; lo que ofreces sale de tu cuenta al publicar y
  vuelve si la retiras, y lo que te pagan te espera «por recoger». Tiene pestañas de Ofertas (con búsqueda),
  Tienda, GTS, Publicar, Mis ofertas e Historial, y te dice qué te falta para aceptar una. **Se
  abre con la 1.ª medalla de cualquier región** (Mayab, Kanto, Johto u Hoenn) y desde entonces queda abierto
  para siempre. Solo con cuenta y con lo tuyo de verdad (el dinero es el que ganas venciendo entrenadores). El
  intercambio directo de antes sigue en **Amigos**. Cada Pokémon del comercio (ofertas, tienda, GTS, los tuyos e intercambios
  directos) tiene **Ver ficha** (`publico/fichas.js`): características con sus IV y EV, naturaleza, habilidad, objeto que lleva,
  teratipo y movimientos.
  - **Tienda** (`servidor/tiendaPk.mjs`): cinco Pokémon al azar, los mismos para todos y uno solo de cada uno; el primero que
    lo paga se lo lleva. Nunca legendarios, singulares ni ultraentes. Cada uno sale shiny 1 de cada 64 veces (y cuesta cinco veces más).
    Cada hora llegan otros.
  - **GTS:** das uno de los tuyos (no legendarios) y llega otro al azar del mismo nivel que vale más o menos lo mismo, según
    las características base de su especie y sus IV; el 12 % de las veces llega uno mejor. Si das un shiny, llega un shiny 1 de
    cada 4 veces (si no, 1 de 128). Lo que llevaba puesto vuelve a tu mochila. Cada cuenta espera una hora entre uno y otro.
- **Amigos (L):** solo con cuenta. Pides amistad por el nombre de la cuenta, aceptas o rechazas
  solicitudes, ves quién está conectado y dónde, y desde ahí le propones un intercambio. **Perfil** enseña los avances de un amigo
  (aunque no esté) o de cualquiera que esté en línea: región, capítulo, medallas, Pokédex y su equipo (especie y nivel). Nunca su
  dinero, su caja ni lo que lleva cada Pokémon. **Mi perfil** es el tuyo.
- **Coliseo (J):** el botón de la corona de laurel abre la ventana del torneo de la **Isla Coliseo** (ver abajo).
- **Admin (K):** el botón de la Master Ball solo les sale a los admins (ver «Shiny y panel de admin»).

## Isla Coliseo: torneos entre amigos

Con las **8 medallas y la LIGA ganada** de tu región, el MARINERO del muelle te lleva a la **Isla Coliseo**
(mapa `91.0`, región `coliseo`): en Hoenn en Ciudad Portual (37,40), en Kanto en Ciudad Carmín (37,29) y en Johto
en Ciudad Olivo (21,60). Es el transporte `coliseo-barco` de cada `proyectos/<región>.json`, con
`requiere: 8` y `soloCampeones: true` (sin la liga te dice que te falta el CAMPEÓN). La isla es de todas las
regiones a la vez: ahí se juntan los campeones de Kanto, Johto y Hoenn. Al desconectarte vuelves a la isla; la
ENFERMERA cura pero no es tu Centro, y el MARINERO te regresa al muelle de tu región.

- **El mapa** lo pinta el usuario en el editor (`http://localhost:7394/isla`, ver EDITOR.md). El diseño
  (`herramientas/disenos/coliseo.mjs`, tileset de la costa 26.14) trae la tierra (pasto con playa, `esTierra`), el muelle
  de madera hasta la llegada (`MUELLE`) y a la RECEPCIONISTA, la ENFERMERA, el ÁRBITRO y el MARINERO. Lo pintado va a `herramientas/disenos/isla-coliseo.pintado.json` y
  `node herramientas/extraer.mjs <rom> --solo-coliseo` (el botón "Aplicar al juego") lo pone encima.
  El barco deja en (29,50): **mientras ahí no haya suelo, el MARINERO de los puertos no sale**. Los rings
  siguen en su lugar (`RINGS_DISENO`): el editor marca dónde se para cada peleador y avisa lo que falta
  para que se pueda jugar.
  La isla de antes (gradas, pisos prestados del Alto Mando, la sala del campeón, Colosalia y Malvalona, jardines,
  aficionados y letreros) quedó en `islaAnterior()`. Sus adornos de `publico/isla.js` (público en las gradas
  y luces) solo salen con `adornos: true`. Para volver a ella, `dibujar` llama a `islaAnterior(L)` y se pone
  `adornos: true`.
  Los retratos del torneo usan los marcos 12 y 19 de la hoja de interfaz y los sprites de entrenador.
  Los controles comparten la barra, los botones, los iconos de objetos y las letras de los menús. Al llegar hay
  una panorámica de la isla, que se omite al caminar. La opción de movimiento reducido del sistema
  desactiva los efectos de cámara y las partículas.
- **J** muestra el duelo en directo con «Ver combate», las llaves y el Salón de la Fama. En pantallas
  grandes se ve toda la isla junto al panel. El ranking toma los títulos guardados de cada cuenta y,
  para invitados, las apariciones en las últimas 30 finales. La corona y la estatua usan al último ganador.
- **Los torneos** (`servidor/coliseo.mjs`): uno a la vez. Quien habla con la RECEPCIONISTA lo abre (con **J**):
  4, 8 o 16 jugadores, **nivel parejo** (50 o 100: tus POKéMON pelean a ese nivel, tu equipo no cambia) y
  **límite de equipo** (3, 4 o 6), sin mochila. Los demás se inscriben en la isla eligiendo con quiénes entran.
  Al llenarse (o cuando quien organiza lo empiece, con 2 o más) se sortea la llave; los huecos son pases libres
  de las mejores semillas. Cada ronda el árbitro **lleva a cada pareja a un ring** (semifinales y final en el
  GRAN RING) y la pelea es la de siempre entre jugadores. Si en 90 s no estás en la isla (conectado y sin otra pelea), pierdes (W.O.); un
  empate se repite y a la tercera pasa la mejor semilla. Las rondas avanzan solas hasta el campeón.
- **Para mirar:** la llave en vivo (J) tiene «Mirar» en cada pelea que se está jugando; los **anuncios** del
  torneo salen arriba en todo el servidor (con «Mirar»); antes de la final, **la entrada de los finalistas**
  (VS con sus equipos); las peleas del torneo tienen **gradas** (hasta 40 mirando, con su cartel de ronda y ring
  y el público dibujado); y al final, **la pantalla del campeón** con su trofeo dibujado en pixeles y confeti.
- **El salón de campeones** (los últimos 30) se guarda en `cuentas/coliseo.json`; cada cuenta lleva sus
  torneos, peleas, victorias y títulos.

**Cuenta de prueba con todo hecho:** `node herramientas/cuentaPrueba.mjs cuentas/regiones.json <Nombre> [--admin cuentas/admin.json]`
(con el servidor **apagado**: el servidor tiene las cuentas en memoria y al guardar pisaría el cambio). Deja la
historia terminada, las 8 medallas y la LIGA en Kanto, Johto y Hoenn (aparece junto al MARINERO del Coliseo de la
región que elijas al entrar), un equipo de nivel 100 que sabe todas las MO, una caja llena, la Pokédex completa,
999 999 de dinero y la mochila llena (MT, MO, objetos clave de Mega/Z/Dinamax/Tera y 3 AMULETOS IRIS). Si la cuenta
no existe, la crea con una contraseña al azar que deja en `cuentas/prueba-<nombre>.txt`.

## Shiny y panel de admin

- **Shiny:** cada salvaje (y el POKéMON de los encuentros fijos), y también tu **inicial**, sale shiny
  **1 de cada 4096**, como en los juegos nuevos (`servidor/shiny.mjs`; se tira aparte del azar de la pelea, así
  los equipos de los entrenadores no cambian). Los jefes legendarios encadenados no. Se ve con la paleta shiny
  de la ROM en la pelea, en tu equipo, en la caja, en el comercio y en el POKéMON que te sigue, con una **★**
  roja junto al nombre. Los **iconos** (los chiquitos del equipo de la izquierda, la caja, el comercio) también:
  la ROM no trae iconos shiny, así que el extractor los arma (`datos/combate/iconos-shiny.png`) dándole a cada
  color del icono el tono shiny del color de su sprite que más se le parece (se parecen, no son exactos); al salir de la Poké Ball suenan y giran las estrellas del juego (`TryShinyAnimation` de la
  expansión: 60 cuadros de espera, 5 estrellas que dan la vuelta y 5 que cruzan en diagonal, y el sonido
  SE_SHINY). Si atrapas uno, el servidor se lo cuenta a todos. En la historia el shiny lo guarda el servidor:
  el navegador no puede volver shiny a uno que no lo es.
- **Amuleto Iris:** el de la ROM (Shiny Charm), en el bolsillo de objetos clave, pero **se usa**: en la mochila,
  USAR gasta uno y durante **30 minutos** los shiny salen **3 veces más** (1 de 1365). Usar otro con el efecto
  andando le suma 30 minutos (hasta 4 horas). El tiempo es de reloj (corre aunque no estés conectado) y se
  guarda en la cuenta (`cuenta.amuleto`); al acabarse te avisa. Cuánto le queda sale en la mochila (en su
  descripción), en «Pokémon de la zona» (H) y en el panel de admin. Las tiendas generales lo venden desde la tercera medalla por 10 000 $. No se puede revender.
- **Panel de admin (K):** quién es admin lo dice `cuentas/admin.json` (se crea solo la primera vez, junto a
  las cuentas; no se sirve por la red ni va a git):

  ```json
  { "admins": ["NombreDeTuCuenta"], "tasaShiny": 4096 }
  ```

  Solo cuentas con contraseña, nunca invitados. El servidor vuelve a leer el archivo si cambia: escribe tu
  nombre y vuelve a entrar (F5). Desde el panel ves a los conectados (dónde están, su equipo, su dinero) y
  puedes **ir** con alguien, **traerlo**, **curar** su equipo o **sacarlo** del servidor (hay que pulsar dos
  veces); **regalar** objetos (con un botón para el Amuleto Iris), dinero (también quitar) y POKéMON del
  nivel que digas, **shiny** si quieres (a ti o a quien elijas; solo a cuentas que juegan la historia);
  cambiar la **probabilidad de los shiny** (de 1 de 1 a 1 de 65 536; se guarda en el archivo) y mandar un
  **aviso para todos**. El servidor revisa cada cosa otra vez y la anota en su consola (`[admin] ...`).

## La historia de Mayab

En [`historia/`](historia/) está la historia de la región de Mayab (basada en Mérida y Yucatán):

- [`mayab.md`](historia/mayab.md): el guion para leer. Xtabay, una organización criminal,
  contrabandea Pokémon y quiere atrapar a Mega Rayquaza en el cráter de Chicxulub para dejar de
  esconderse. Los ocho líderes y [CAMPEÓN] te ayudan a arruinarle los planes. También trae el
  postjuego y los eventos del MMO.
- [`mayab.json`](historia/mayab.json): sus datos (lugares, personajes, gimnasios y Liga).
- [`mundo.json`](historia/mundo.json): qué mapa es cada lugar (los diseñados, `90.n`, y unos de la
  ROM como Chichén Itzá), qué puertas van a dónde, dónde está cada personaje y cada parada de
  colectivo, y en qué capítulo se abre cada zona. Si lo cambias, `node herramientas/mayab.mjs`
  vuelve a armar los mapas (el extractor también lo hace al final).
- [`guion.json`](historia/guion.json): lo que se juega, con los 16 capítulos, sus pasos, los
  diálogos, los combates y el equipo de cada entrenador.

**Se juega con cuenta.** Los invitados pasean libres por Mayab, sin historia, y no pueden
intercambiar con quien la juega. Así va:

- Empiezas en tu cuarto, sin Pokémon: se aclara la pantalla, [FAMILIA] sube por la escalera, camina
  hasta ti y te cuenta lo del meteorito (la escena es solo de tu navegador; si te sales antes, la
  encuentras abajo, en la cocina). El objetivo de ahora sale arriba a la derecha con el capítulo y
  tus medallas (**Q** lo minimiza).
- Avanzas hablando con la gente (**Z**): te cuentan, te dan a elegir o te retan. En el Gran Museo
  escoges tu inicial en la **pantalla de iniciales de Quetzal** (la mochila del profesor Abedul,
  sacada de la ROM): ← → eligen la Poké Ball, ↑ ↓ cambian de página y A la abre y pregunta
  «¿Quieres este Pokémon?». Las páginas son la de Mayab (Treecko, Fuecoco y Quaxly), las de cada
  región que trae Quetzal (Kanto a Paldea y los de Quetzal: Browt, Pombon y Gecqua) y sus 18 tríos
  de un solo tipo. Tu rival se lleva el de la Poké Ball siguiente de la misma página (en las de
  región, el que le gana al tuyo). Sin los datos de la pantalla queda el menú de texto con los tres.
- **La historia te busca:** cuando te acercas (5 pasos o menos) al personaje que toca en ese
  momento, sale el «!», camina hasta ti y te habla solo, sin tener que buscarlo ni pulsar Z. Lo
  hacen los que vienen a contarte algo, darte a elegir o retarte, como tu rival; los líderes, las
  paradas de colectivo y los pasos de llegar a un lugar o ver una escena esperan a que les hables. Te avisa una vez por mapa (si te alejas y
  vuelves, otra vez). Si se tuvo que mover, después regresa a su lugar.
- **A quién buscar:** sobre el personaje de la historia con el que toca hablar (o pelear) sale un **«!»
  dorado** que sube y baja, y si está fuera de la pantalla, una flecha dorada en el borde apunta hacia él.
  Lo mismo para el líder del gimnasio que toca (el que te falta y ya puedes retar) y, cuando hay que llegar
  a otro lugar, para el barquero o el transporte que te lleva ahí. El servidor manda quiénes son
  (`actores` y `claves` en el estado de la historia); se quita al hablarles o vencerlos.
- **Los que se van, se van caminando:** cuando alguien termina su parte (tu rival al irse del
  laboratorio, por ejemplo), en vez de desaparecer camina hasta la puerta más cercana (suena la
  puerta) o hasta el borde del mapa, o al menos se aleja de ti, y entonces desaparece.
- **Combates de la historia:** contra entrenadores con equipo fijo. Son los reclutas y
  administradores de Xtabay, tu rival, los 8 líderes de gimnasio (cada uno con su tipo y un as con
  Mega, Z, Dinamax o Tera), el Alto Mando, [CAMPEÓN] y Rayquaza enloquecido al final.
  - La IA elige el movimiento que más daño hace (tipo, STAB, precisión), cambia al Pokémon al que
    mejor le va y guarda a su as para el final.
  - Cada clase de rival tiene su música del juego y su fanfarria al ganar.
  - Si pierdes, lo vuelves a intentar.
  - Ganar da la experiencia ×1,5 de los combates contra entrenadores.
- **Tu equipo es el que atrapas.** En la historia el editor (**E**) solo deja cambiar movimientos y
  objetos y ordenar el equipo; especie, nivel, IV, EV, naturaleza, habilidad y teratipo quedan como
  salieron. Lo que atrapas con el equipo lleno va a la **caja** (120 lugares), que también está en
  el editor.
- **Mochila y dinero:** empiezas con 3000 ₽, 5 Poké Balls y 3 Pociones. Con **B** abres la mochila
  (bolsillos como en el juego, con la descripción de cada objeto de la ROM): usar medicinas fuera de
  pelea, dar un objeto a un Pokémon o tirarlo. Ganarle a un entrenador da su premio en dinero.
- **Tiendas y Centros Pokémon:** el dependiente de la tienda compra y vende (lo que vende crece con
  tus medallas); la enfermera del Centro cura a tu equipo. Si te quedas sin Pokémon pierdes el 10 %
  del dinero (`PIERDE` en `mochila.mjs`; rendirte cuesta lo mismo, pero te quedas donde estás; si se corta la conexión, nada) y vuelves al último Centro Pokémon donde estuviste, o al del último pueblo con Centro al
  que llegaste (no hace falta haber curado ahí); solo si todavía no conoces ninguno, a tu casa.
  El viaje (con su fundido) se hace al cerrar la ventana de la pelea, no detrás de ella: el navegador
  guarda lo que manda el servidor desde ese viaje hasta que la cierras (`estado.trasPelea` en
  `publico/juego.js`; igual cuando ganar te lleva a otro lado, como en la liga).
- **Entrenadores de los sacbés:** si pasas frente a uno (en la línea a donde mira, sin nada en
  medio) te ve: sale el «!», camina hasta ti y te reta. Su equipo es de los Pokémon de la zona y
  siempre el mismo; vencido, ya no te reta (se guarda en tu cuenta). También se les puede hablar.
- **Las zonas se abren por capítulo:** si todavía no toca, alguien te detiene en la entrada. Desde
  la primera medalla, los **colectivos** (paradas en las ciudades) te llevan a donde ya fuiste. En
  el postjuego también hay lanchas a las islas.
- **Cooperativo:** en los momentos marcados (la guardería, la defensa del barrio, el asalto, el anillo y la red
  de nodos de Xtabay) los amigos que estén en el mismo mapa y en ese mismo paso avanzan juntos
  cuando uno gana.
- **Todo lo decide el servidor:** tu capítulo, lo que hiciste, tus medallas, tu equipo, tu caja y
  dónde te quedaste se guardan en tu cuenta. El navegador solo dice «hablé con este» o «elegí esta
  opción».

Los nombres como `[RIVAL]`, `[CAMPEÓN]` o los de los líderes son placeholders: se cambian en
`guion.json` y `mayab.json`. En el juego se ven entre paréntesis, porque las letras de la ROM no
tienen corchetes.

### Los mapas de Mayab

Cada ciudad, barrio y sacbé es un diseño en [`herramientas/disenos/`](herramientas/disenos/), uno
por archivo. Un diseño solo trae números de piezas y coordenadas (nada sacado de la ROM); el
extractor lo dibuja con los gráficos de tu ROM y lo guarda en `datos/mapas/90.n.json`, igual que un
mapa de la ROM.

- **Mérida:** Las Américas (donde empiezas) ↔ Circuito Colonias ↔ Chenkú; Las Américas ↔
  Periférico ↔ Kanasín; Las Américas ↔ Centro ↔ Paseo de Montejo ↔ Periférico; Centro ↔ Esperanza.
- **Norte:** Periférico ↔ Sacbé 1 ↔ Dzibilchaltún (la Liga; también hay un túnel) ↔ Sacbé 2 ↔
  Progreso ↔ Sacbé 3 ↔ Chicxulub (lanchas del cenote al gimnasio y al cráter) ↔ Sacbé 12.
- **Este:** Kanasín (cruzando el monte) ↔ Sacbé 7 ↔ Izamal ↔ Sacbé 8 ↔ Chichén Itzá (por el Templo
  de los Guerreros).
- **Oeste:** Chenkú ↔ Sacbé 5 ↔ Sacbé 6 (Hacienda Yaxché) ↔ Celestún.
- **Sur:** Esperanza ↔ Sacbé 9 ↔ Cuzamá, y Sacbé 9 ↔ Sacbé 10 ↔ Uxmal.
- **Bajo tierra:** el Anillo de Cenotes une la cueva de Cuzamá con la del Sacbé 12.

Para cambiar uno:

- `base` es el mapa de la ROM cuyo tileset usa (Las Américas el de Ciudad Calagua, Chenkú el de
  Ciudad Petalia...). `dibujar(L)` pinta con [`herramientas/lienzo.mjs`](herramientas/lienzo.mjs):
  `bordes`, `arboles`, `tierra`, `adoquin`, `arena`, `mar`, `hierba`, `flores`, `cenote`,
  `escalon`; los árboles, caminos y orillas se acomodan solos al final.
- `L.edificio(mapa, x, y, w, h, dx, dy)` copia un pedazo de un mapa de la ROM (una casa, un
  gimnasio, la entrada de una cueva) con sus puertas, que llevan al interior de la ROM. Con
  `{ a: '14.0@gym-uxmal' }` la puerta lleva a una copia aparte de ese interior. `L.centro` y
  `L.tienda` ponen un Centro Pokémon y una tienda, cada uno con su interior propio.
- Una puerta también puede llevar a otro diseño: `{ a: 'palacio-gobierno', w: 'entrada', etiqueta:
  'palacio' }` (la clave del otro diseño y el nombre de su puerta). Un diseño con `interior: true`,
  `suelo` (el metatile del piso) y `base` (un interior de la ROM con el tileset) es un **interior
  propio**, como `palacio.mjs` y `casamontejo.mjs`.
- `L.entrenador` pone a un entrenador de camino (lo que ve, su clase y sus textos). Con qué pelea
  cada entrenador (también los de los gimnasios y cuevas de la ROM) se decide en
  [`historia/entrenadores.json`](historia/entrenadores.json); la guía para añadirlos, cambiarlos y
  revisarlos está en [ENTRENADORES.md](ENTRENADORES.md).
- `L.salida('este', 14, 2, 'sacbe-7')` abre el borde: dos diseños cuyas salidas se nombran uno al
  otro quedan unidos por ese tramo.
- `L.cartel`, `L.leyenda` y `L.npc` ponen letreros y gente con sus textos.
- Después: `node herramientas/extraer.mjs <rom> --solo-mapas` (se puede con el servidor andando) y
  reiniciar el servidor.

## Las historias de Hoenn, Kanto y Johto

Cada región del servidor de regiones tiene su historia, con el mismo motor que Mayab
(`servidor/historia.mjs`) y sus datos en `historia/<región>.json` (los carga `servidor/historias.mjs` junto con
el proyecto de esa región: los líderes, la liga, las MO y los transportes son los del proyecto). Se juegan
desde el despertar en tu cuarto hasta la Liga, siguiendo el recorrido de Quetzal en las tres.

| Región | Historia | Para leer | Capítulos | Legendarios y jefes |
|---|---|---|---|---|
| Hoenn | **Hoenn en Quetzal** | [`hoenn.md`](historia/hoenn.md) | prólogo y 1–11 | Groudon, Kyogre y Rayquaza |
| Kanto | **Kanto en Quetzal** | [`kanto.md`](historia/kanto.md) | prólogo y 1–9 | más de 70 parados por sus mapas (Articuno, Zapdos, Mewtwo, Mew...) |
| Johto | **Johto en Quetzal** | [`johto.md`](historia/johto.md) | prólogo y 1–9 | Ho-Oh y Lugia en la historia, y 103 parados por sus mapas |

Lo que el motor sabe hacer en estas historias (todo en el JSON):

- **Jefes encadenados** (`jefe: { especie, nivel, grillete }`): no se huye ni se lanzan Poké Balls, el grillete
  les sube las características, al perder se duermen y **no se atrapan** (eso queda
  para cuando decidamos qué hacer con los legendarios). Al liberarlos, un **anuncio** a todo el servidor.
- **Clima por capítulo** (`climas`): qué lugares tienen qué clima, desde y hasta qué paso.
- Personajes con sprite de la ROM (`g`), con el icono de su especie (`pk`, para los legendarios sin sprite de
  mapa) o encadenados (`cadena`); que salgan solo en ciertos capítulos (`ver`) o desde un paso (`desde`).
- **Zonas cerradas** hasta un capítulo (`cerrados`), NPCs de la ROM que se esconden porque cuentan la historia
  oficial (`ocultar`), **regalos** por medalla (las MO y los objetos de Mega, Z, Tera y Dinamax), la liga como
  paso (`campeon`) y transportes de la historia (`paradas`, como los colectivos de Mayab).
- **Cinemáticas de la ROM** (`datos/cinematicas.json`): `herramientas/cinematicas.mjs` sigue los guiones originales y
  guarda quién camina, a dónde, qué dice, qué suena y cuándo empieza la pelea. Qué guion es cada una está en
  `historia/<región>-cinematicas.json`; el navegador las repite (`publico/cinematica.js`) y el servidor decide cuándo
  salen y qué dan (`servidor/cinematicas.mjs`). Un paso usa las suyas con `cine` (antes de pelear) y `tras` (al ganar); las que
  no son de un paso van en `escenas` (`{ id, actor | npc | cine, desde, hasta, siempre, grupo }`; con `grupo`, verla en un mapa
  cuenta en todos). Los nombres de escena son únicos entre las tres regiones: los de Kanto empiezan con `k-` y los de Johto con `j-`.
- **Lo que una escena puede pedir o hacer**: salir cada vez que entras (`visita`) o solo mirando hacia un lado (`dir`); cobrar
  (`paga`), curar (`cura`), llevarse un objeto (`toma`) o un POKéMON del equipo (`entrega`), mirar qué llevas (`pide`), empezar el
  reto de un entrenador (`reta`), recordar algo (`pone`) y pedirlo (`si`), llevarte a otro lado (`va`) y no encadenar la de la
  casilla donde te deja (`para`: los carros del gimnasio de Azalea, los remolinos). Si falta lo que pide, te dicen lo que diría la ROM.
- **Quién está y cuándo**: `desde` y `fin` aceptan un paso, `e:<escena>`, `t:<entrenador>` y varios con `|`. `propios`
  hace lo mismo con la gente que la ROM ya puso en el mapa, `turnos` con los entrenadores del proyecto, y `releva` deja
  que dos compartan casilla sin salir a la vez. `agua`, `mesa`, `fondo` e `invisible` permiten ponerlos donde no se pisa.
- **La gente de Kanto y Johto** (`datos/gente.json`, `herramientas/gente.mjs`): en la ROM cada persona aparece, se mueve, dice
  otra cosa o se va según las banderas de la partida. `herramientas/linea.mjs` recorre la historia en nuestro orden, guion por
  guion, y de ahí sale quién está en cada mapa en cada momento. Si escribes a alguien a mano en `historia/<región>.json`, manda el
  tuyo. Con `node herramientas/linea.mjs <rom> kanto --mapa 37.58` se ve lo que cambia en un mapa.
- **Los entrenadores de Kanto y Johto** (`herramientas/entrenadoresRom.mjs`) están en su sitio de la ROM, con su equipo, sus
  palabras y su foto; el TEAM ROCKET, solo mientras dura su parte. Los líderes y la liga conservan el equipo de
  `herramientas/dificultad.mjs`.
- **POKéMON en los mapas**: los que la ROM pone como personajes (257 a 9999 en sus gráficos) usan el dibujo de los que te
  siguen, con su forma, y dan su grito al hablarles.
- **Ascensores, barcos y puertas** con sus reglas: se elige el piso y se sale caminando (`ascensor`), un paso puede cerrar un
  camino hasta otro (`cerrados`, `cierra`) y hay viajes que solo abren después (`transportes` del proyecto).
- **Tiendas**. Todos los tenderos venden Revivir Máximo (4 000 $) y Poción Máxima (2 500 $) desde el principio.
  Las máquinas siguen ofreciendo bebidas. Las tiendas generales añaden productos de la zona y las MT se desbloquean con medallas.
  En Portual, Carmín y Trigal hay puestos separados de megapiedras (10 000 o 25 000 $), teralitos (10 000 $), mentas y habilidad,
  entrenamiento y evolución. Usa AvPág y RePág para avanzar por los catálogos largos. Las tiendas excluyen los Caramelos
  Raros, los Caramelos Exp., el Maxicaramelo, las chapas y las mejoras de IV.
- **Grandes almacenes**. Busca el mostrador de combate en Calagua (tercera planta, a la derecha), Azulona (P2)
  y Trigal (2F, a la derecha). Los seis primeros artículos son MT que cambian a cada hora en punto. Al abrir la tienda
  verás cuántos minutos faltan para el cambio. Las tres ciudades ofrecen selecciones distintas de las 17 MT que no
  venden las tiendas generales ni regalan los líderes. Las otras secciones ofrecen entrenamiento, mentas, objetos
  de habilidad, megapiedras y teralitos. En Calagua hay megapiedras en la cuarta planta y teralitos junto a las gemas en la quinta.
- **Jefe Papu** espera en la sala de Máximo de Cueva Granito. Con las ocho medallas de Hoenn puedes retar a su equipo
  de nivel 100 con seis IV perfectos y EV entrenados (252/252/4). Cada victoria da 20 000 $ e inicia una espera de 12 horas por cuenta. La primera incluye un ticket
  para capturar a Lugia, Ho-Oh, Deoxys, Latias o Latios al nivel 70. Canjéalo con Papu, incluso durante la espera.
  El ticket solo se gasta al capturar. Las revanchas dan un dragón no legendario de nivel 50 con al menos tres IV
  perfectos, de 5 a 9 Caramelos Raros, de 2 a 10 Maxipepitas o una megapiedra para un Pokémon de tipo Dragón (25 % cada opción). Papu guarda los premios que no caben.
- **Excavar** en rutas, bosques y cuevas. Mira hacia un montículo brillante desde la casilla vecina y pulsa A (Z o espacio).
  Hace falta tener la MT28 o llevar un Pokémon que sepa Excavar. La MT se conserva. Cada punto da un objeto por jugador
  y día del servidor. Hay un 40 % de Polvo Estelar, 20 % de Pepita, 25 % de bayas u objetos de combate, 12 % de Caramelo
  Exp. y 3 % de Caramelo Raro. Si falta espacio, el premio se mantiene en el mismo lugar hasta que cambie el día.
- **Objetos** (`datos/hallazgos.json`, `servidor/hallazgos.mjs`): las POKé BALL del suelo y los objetos escondidos (una
  vez por jugador), las bayas que crecen, la gente que regala algo (a veces a cambio de un objeto, de una respuesta o de cuántas
  especies llevas), las cañas de pescar, las tiendas con su propia lista y las máquinas de bebidas.
- **VUELO** (`servidor/vuelo.mjs`): en el Mapa (G) sale la lista de pueblos con Centro Pokémon que ya visitaste; eliges uno y
  aterrizas en su puerta. Hace falta la medalla de la región (la 6.ª en Hoenn, la 3.ª en Kanto, la 5.ª en Johto; al ganarla te
  dan la MO02, también si ya la tenías) y estar al aire libre. Como todas las MO, no pide un Pokémon que la sepa: solo la medalla.
- **BICI:** con una en la mochila aparece su botón arriba a la derecha (tecla `U`) para montarte y bajarte: vas a 12 casillas
  por segundo, los demás te ven en ella y tu POKéMON espera en su POKé BALL. Afuera y en las cuevas, no dentro de los
  edificios (`servidor/mo.mjs`; se ve como un SUICUNE). Por el Camino de Bicis, los rieles, las cuestas de barro
  y las casetas que la ROM guarda solo se pasa en ella (`biciMap` en `reglas.js`; los saca `detalles.mjs`): si la llevas, te
  subes solo. Sin ella, el aviso dice dónde te la dan en tu región; a quien quedó del otro lado se le presta una hasta que
  salga de ese mapa.
- **ACERTIJOS de los gimnasios** (`servidor/acertijos.mjs`; sus datos los saca `herramientas/acertijos.mjs` y los dibuja
  `publico/acertijos.js`): Azuliza a oscuras (cada entrenador vencido da luz), los interruptores y rayos de Malvalona, los
  chorros de vapor de Lavacalda, las salas de Petalia (con el tapete de abajo se regresa), las puertas giratorias de Arborada,
  los botones de Algaria y el hielo que se rompe de Arrecípolis (caes al sótano). Cada jugador tiene los suyos: lo que mueve uno
  no se lo mueve a otro. Al salir del mapa vuelven a su lugar, y quien ya tiene esa medalla los encuentra resueltos.
  En Kanto y Johto: los botes de basura de Carmín (dos botones, uno junto al otro), las puertas de Canela (contestas, o peleas
  con quien la cuida), las plataformas de Endrino, las estatuas de la Mansión Pokémon, los botones de Malvalanova y las
  barreras de la Calle Victoria. Lo que el juego recuerda para siempre queda en la cuenta (`acertijosHechos`), y a quien
  aparece encerrado (una partida de antes) se le abre.
- **FUERZA empuja las rocas** (`servidor/rocas.mjs`, `rocas` del mapa): le hablas a una, usas FUERZA y desde ahí la empujas
  caminando, de una en una. Caen por los huecos al piso de abajo y abren botones. Vuelven a su lugar al salir del mapa, o
  si le hablas a una otra vez y dices que sí. Cada quien ve las suyas.
- **BUCEO** (con 7 medallas; la MO la da MÁXIMO): en el agua honda (más oscura) pulsa `U`, su botón o ESPACIO para bajar, y
  otra vez abajo para salir donde entre la luz. Bajo el agua hay POKéMON entre las algas. Los datos los saca
  `herramientas/buceo.mjs` (`hondas`, `bucea`, `sube`, `tapadas` de cada mapa).
- **El evento de los REGI:** en lo hondo de la RUTA 134 se baja a la CÁMARA SELLADA. Las placas están en braille
  (`publico/braille.js`: primero los puntos y luego las letras). Con EXCAVAR se abre la pared, y con WAILORD primero y
  RELICANTH al final del equipo se abren las tres ruinas de los REGI, cada una con su propio acertijo. Con los cinco REGI en
  el equipo aparece REGIGIGAS.
- **Paneles de las RUINAS ALFA** (`publico/paneles.js`): 16 piezas que se cambian de dos en dos; el servidor repite tus
  cambios para saber si de verdad quedó armado.
- **El suelo que te lleva** (`empujes` del mapa, `empujon` en `reglas.js`): hielo, flechas que hacen girar y corrientes. La de
  las Islas Espuma te tira al último piso hasta que caen dos rocas al agua. En la Ruta Helada, la CHICA KIMONO atorada en el hielo se va
  cuando la empujas por la espalda.
- **Zonas a las que aún no te toca entrar:** el servidor manda con cada mapa sus salidas cerradas y lo que se dice (`cierres`), y el
  navegador lo dice en la puerta o en el borde, sin entrar y salir. Si algo se abre mientras estás ahí, se avisa.
- **Bordillos:** se brincan aunque abajo el suelo esté a otra altura (como en la ROM): así se baja a la playa de Calagua.
- **SURF desde la orilla:** al agua solo se entra a la altura del suelo (elevación 3), como en la ROM. Desde un borde alto
  se caía a charcos sin salida; quien se guardó en uno aparece en su último Centro POKéMON al volver a entrar.
- **CASINO** de Malvalona, Azulona y Trigal (`servidor/casino.mjs`, `publico/casinoReglas.js`): con el MONEDERO compras FICHAS en el mostrador (hasta 9999, van en
  la cuenta), juegas en las tragaperras y la ruleta y las cambias por Pokémon, MT y objetos, o por dinero en la caja. Los premios cambian
  cada hora, iguales para todos; **Ver ficha** enseña el Pokémon exacto que te llega. Todo lo sortea el servidor.
- **Oficios** (`servidor/oficios.mjs`, leídos por `herramientas/oficios.mjs`): 17 personas te cambian un POKéMON por el suyo (el
  que piden y los datos del que dan son los de la ROM); en DEVON, en ISLA CANELA y en las RUINAS ALFA reviven FÓSILES (los de
  GALAR, de dos en dos), que salen en la TORRE ESPEJISMO y, a veces, al romper piedras con GOLPE ROCA (esto último es de aquí:
  el juego no los da); la LOTERÍA de CALAGUA y la de TRIGAL, una vez al día (el premio gordo es un AMULETO IRIS: la MASTER BALL
  solo la da la historia).
- **Partidas con sus reglas aparte** (`servidor/partidas.mjs`; cada tipo en `servidor/partidas/`, sus textos y tablas los lee
  `herramientas/partidas.mjs`): mientras dura una, `j.partida` cambia tu mochila, lo que sale y cómo termina, y el marcador de
  la esquina (`publico/marcador.js`) dice cómo vas. Si se te va la conexión sigue ahí 10 minutos.
  - **PARTIDA SAFARI** (RUTA 121, mostrador derecho): 500 $, 30 SAFARI BALLS y 500 pasos. En Quetzal las zonas SAFARI están
    abiertas a cualquiera; la partida es aparte y te devuelve a la entrada.
  - **CONCURSO DE CAPTURA DE BICHOS** (casetas del PARQUE NACIONAL, en JOHTO): solo tu primer POKéMON, 8 minutos y hasta cinco
    capturas (van a la CAJA); se puntúa la mejor como en la ROM y hay premio para los tres primeros.
- **CASA TRETA** (RUTA 110, `servidor/treta.mjs`, leída por `herramientas/treta.mjs`): el MAESTRO TRETA se esconde en la entrada;
  al encontrarlo abre la cortina de su siguiente desafío. En cada una de las ocho habitaciones hay un pergamino con el código de
  la puerta, y detrás te da un premio. Del segundo al séptimo piden de 3 a 8 medallas y el último, ser CAMPEÓN; con los ocho
  hechos eliges cuál repetir. Lo que llevas va en la cuenta (`treta`).
- **CONCURSOS POKéMON** (CIUDAD CALAGUA, `servidor/concursos.mjs`, `servidor/concursos/`, `publico/concurso.js`; reglas y textos los
  lee `herramientas/concursos.mjs` en `datos/concursos.json`): en un mostrador, contra la gente de la ROM (de NORMAL a EXPERTO);
  en el otro, con amigos (se espera un minuto en la sala y la casa completa los cuatro). Votación, cinco turnos con combos,
  público y CINTAS; con muchos puntos en EXPERTO te hacen un cuadro para el MUSEO. Los POKéCUBOS se hacen con BAYAS en la
  **LICUABAYAS** (`servidor/licuadora.mjs`), solo o entre varios, y se dan en E → Concurso.
- **BASES SECRETAS** (`servidor/bases.mjs`, `publico/base.js`, reglas compartidas en `publico/baseReglas.js`; las lee
  `herramientas/bases.mjs` en `datos/bases.json`): con un POKéMON que sepa DAÑO SECRETO (la MT la regalan en la RUTA 111) abres
  uno de los 75 lugares de Hoenn. Una por cuenta y cada lugar de quien llegó primero; los demás la ven abierta, entran y una vez
  al día pelean con el equipo de su dueño. Se decora desde su PC (hasta 16 de 120 decoraciones), tocando el plano. Los 24
  interiores se repiten: dentro solo ves a quien está en la misma base (`j.base`). En la ROM solo quedaron dos vendedores de
  decoraciones (CIUDAD ARBORADA); las demás se compran en el propio PC, y los ESCUDOS y el ADORNO CRISTAL son premios.
- **FRENTE BATALLA y TIENDAS DE BATALLA** (`servidor/partidas/frente.mjs`, `servidor/frente/`, `publico/frente.js`; los lee
  `herramientas/frente.mjs` en `datos/frente.json`): las TIENDAS están en VERDEGAL, PORTUAL y PARDAL (tres combates y un objeto);
  al FRENTE se llega en el FERRY de PORTUAL o CALAGUA siendo CAMPEÓN. TORRE, CÚPULA, PALACIO, DOJO, FÁBRICA y SIERPE, cada una
  con sus reglas (y la PIRÁMIDE, aquí abajo; `servidor/combate/reglas.mjs` y las de cada sitio), en NIVEL 50 o LIBRE, y en dobles donde los hay. Se pelea
  con copias: a tu equipo no le pasa nada. Siete seguidos dan PUNTOS de BATALLA (tres veces los de la ROM; en la cuenta, `frente`)
  que se canjean por objetos con precios propios; con suficiente racha sale el as del sitio y da su SÍMBOLO de PLATA u ORO. Cada
  quien está solo en su sala. Si se va la conexión, el desafío espera 10 minutos (la primera vez que se corte en plena pelea se
  repite; la segunda se pierde). Lo de jugar en pareja por cable no está.
- **PIRÁMIDE BATALLA** (en el FRENTE; `servidor/frente/piramide.mjs`): siete pisos a oscuras que se arman al azar con los
  dieciséis cuadros de la ROM (`acertijo.cuadros` en el mapa, `deCuadros` en `publico/reglas.js`), con entrenadores que te ven,
  salvajes y objetos. Los tres POKéMON entran sin objetos y nadie los cura: solo cuentas con la BOLSA PIRÁMIDE (A sin nadie
  enfrente), que se conserva de un desafío a otro si llegas a la cima. Cada victoria deja ver más lejos y da una pista.
- **COLINA DESAFÍO** (RUTA 111, con el equipo entero y sin condiciones; `servidor/frente/colina.mjs`): cuatro desafíos de cuatro
  pisos contra el reloj, a tu nivel. El dueño regala algo según el tiempo, una vez al día por desafío, y el PANEL de TIEMPOS
  guarda las mejores marcas. Los pisos de los dos sitios los lee `herramientas/piramide.mjs`.
- **ISLAS SETE** (Kanto): con siete medallas, BILL te espera en ISLA CANELA y te lleva a ISLA PRIMA; desde ahí el barco
  (`barcos` de `proyectos/kanto.json`, `deBarcos` en `servidor/proyectos.mjs`) une CARMÍN con las islas que la historia haya abierto.
  La de CELIO (el METEORITO, los MOTORISTAS, PEDRITA, el RUBÍ, el ZAFIRO y el ALMACÉN ROCKET) va aparte de los capítulos: su
  objetivo sale debajo del principal (`aparte` en `historia/kanto.json`). Sus acertijos (`servidor/sete.mjs`, `herramientas/sete.mjs`):
  el hielo fino de la CUEVA GLACIADA, los puntos y la puerta de CORTE de la CUEVA PUNTEADA, las dos contraseñas del ALMACÉN, las
  siete rocas de la LLAVE SETE (hasta entonces las RUINAS SETE están dormidas) y el triángulo de ISLA ORIGEN. El tendero de los
  RECREATIVOS de ISLA SECUNDA vende el MISTI-TICKET y el ORI-TICKET para ROCA OMBLIGO e ISLA ORIGEN. En esta ROM la VÍA ISLA TERA
  está a medio dibujar y los huecos de la CUEVA PUNTEADA no dejan caer: los dos se completaron (`CAMBIADOS` en `herramientas/mapas.mjs`).
- **TORRE DESAFÍO** (ISLA SÉTIMA; `servidor/frente/desafio.mjs`): en la ROM está «en construcción», así que esta es propia. Ocho pisos
  contra el reloj con todo tu equipo, un entrenador del FRENTE en cada uno a tu nivel, INDIVIDUAL, DOBLE o VARIADO. El dueño regala algo
  según el tiempo, una vez al día por desafío, y hay PANEL de TIEMPOS.
- **Objetos que mejoran a un POKéMON** (`servidor/mejoras.mjs`): vitaminas, plumas y mochis (EV), los de IV, CÁPSULA y PARCHE
  HABILIDAD, MENTAS, CARAMELOS EXP. (hasta el tope de nivel de tus medallas), TERALITOS y el MOCHI de borrón. Y todas las POKé
  BALLS especiales hacen lo suyo (`servidor/combate/objetos.mjs`): de noche o en cuevas, buceando, pescando, repetidas...
- **Motes y EO**: el mote se cambia en la ventana del equipo (E → Datos) o con el INSPECTOR de PORTUAL; nadie te lo pregunta al
  darte un POKéMON. Los que llegan por un intercambio guardan su primer dueño (`eo`): ganan 1,5 veces la experiencia, cuentan
  con su Nº ID en la LOTERÍA y su mote ya no se cambia.
- **GUARDERÍA** (`servidor/crianza.mjs`): se maneja desde la Caja de tu equipo (E), como dice la ROM («desde cualquier PC»).
  Dejas dos; con los grupos huevo y el género de la ROM, cada 256 pasos puede aparecer un HUEVO (hasta 5), que se abre
  caminando. La cría hereda 3 IV (5 con Lazo Destino), la naturaleza de quien lleve Piedra Eterna y la habilidad de la madre; no
  hereda movimientos. Los inciensos no cambian la cría.
- **Lo que Quetzal añade a Hoenn**: los entrenadores del anime (salen cuando ABEDUL te da la POKéDEX NACIONAL, siendo
  campeón), el TEAM ROCKET en 16 pueblos (se le gana una vez) y los legendarios parados en los mapas. Cada legendario
  mira tu equipo **al entrar** a su mapa (`pide`, explicado en `servidor/legendarios.mjs`); si huyes, vuelve a salir al entrar otra vez.
  REGIROCK, REGICE y REGISTEEL no piden equipo: sus ruinas están selladas (`cerrados`) hasta tener BUCEO, como en la ROM.
  Kanto y Johto tienen los suyos, el trío del TEAM ROCKET después de la Liga y a MAGNO y AQUILES con sus Prismas.
- `herramientas/spritesHistoria.mjs <rom>` agrega al final de `datos/npcs.png` los sprites que piden las
  historias (sin cambiar el orden de los que ya están). `herramientas/npcsKanto.mjs <rom>` pone la gente de los
  **Centros Pokémon y tiendas de Kanto** (sus sprites vienen aparte en la ROM y antes no se sacaban: Kanto no
  tenía enfermeras ni dependientes).

## Cómo está hecho

```
app/
├── herramientas/      ← lee la ROM (formato pokeemerald) y genera datos/
│   ├── extraer.mjs    ← el comando del paso 1
│   ├── rom.mjs        ← LZ77, paletas, tiles, PNG, texto del juego
│   ├── mapas.mjs      ← tabla de mapas, nombres, dibujo en dos capas
│   ├── personajes.mjs ← todos los personajes 16×32 que caminan, juntos en un atlas, con su paleta (y nombre si se conoce)
│   ├── foto.mjs       ← la receta de Potter: el chico de la ROM con pelo, bandana, lentes y sudadera nuevos (va al final del atlas)
│   ├── npcs.mjs       ← NPCs y carteles de cada mapa: sprite, movimiento, lo que dicen
│   ├── guiones.mjs    ← lee los guiones (scripts) de la ROM para sacar sus textos, sin ejecutarlos
│   ├── pokemon.mjs    ← especies, movimientos, habilidades, objetos, sprites y encuentros
│   ├── interfaz.mjs   ← gráficos de la pantalla de pelea: fondos de terreno, cajas, menús, letras
│   ├── espaldas.mjs   ← el chico y la chica de espaldas lanzando la Poké Ball (4 cuadros) y su animación de la ROM
│   ├── rivales.mjs    ← los 285 entrenadores de frente de la ROM (los de Kanto y Johto, al final) y cuál le toca a cada sprite y clase
│   ├── arte.mjs       ← agrega el arte propio (arte/) a espaldas.png y rivales.png; solo: node herramientas/arte.mjs
│   ├── marcos.mjs     ← los 20 marcos de ventana (busca su tabla en la ROM y los dibuja)
│   ├── animaciones.mjs ← guiones de animación de los 1015 movimientos, partículas y sus fondos
│   ├── musica.mjs     ← canciones e instrumentos del motor de sonido del GBA (MP2K)
│   ├── gritos.mjs     ← la tabla de gritos y la compresión de audio propia de Quetzal
│   ├── gritosRed.mjs  ← baja de internet los gritos que la ROM no trae (Kanto y Johto)
│   ├── mayab.mjs      ← arma los mapas de Mayab con los diseños, los de la ROM y historia/mundo.json
│   ├── entrenadores.mjs ← prepara a los entrenadores de Mayab con historia/entrenadores.json y los revisa (ver ENTRENADORES.md)
│   ├── lienzo.mjs     ← con qué se dibuja un mapa nuevo: piezas, caminos, árboles, orillas, edificios y puertas
│   ├── disenos/       ← los 25 mapas de Mayab (ciudades, barrios y sacbés) y cómo se unen sus bordes
│   ├── region.mjs     ← el mapa de la región de Mayab con las piezas y el cursor del mapa del PokéNav
│   ├── regiones.mjs   ← Kanto, Johto y Hoenn: qué mapas son de cada una y los nombres de sus lugares
│   ├── iniciales.mjs  ← la pantalla de iniciales de Quetzal: fondo, Poké Balls, mano, círculo y sus listas
│   ├── traductor/     ← traduce el código C de las animaciones de combate a JavaScript (ver abajo)
│   ├── romDispersa.mjs ← arma datos/anim/rom.bin con solo los bytes de la ROM que usan las animaciones
│   ├── habitat.mjs    ← dónde sale cada Pokémon (datos/habitat.json, para la Pokédex)
│   ├── thumb.mjs      ← intérprete de Thumb: corre las funciones de la ROM que animan los tilesets
│   ├── tilesAnim.mjs, animMapas.mjs ← qué casillas se mueven en cada tileset y en cada mapa (agua, flores...)
│   ├── efectosCampo.mjs ← los efectos del campo de la ROM: hierba, polvo, huellas, salpicaduras, sombra del salto
│   ├── seguidores.mjs ← los POKéMON chiquitos que te siguen (formato FFP2 de Quetzal) y cuál le toca a cada especie
│   ├── spritesHistoria.mjs ← agrega a datos/npcs.png los sprites que piden las historias de las regiones
│   ├── ponerAlDia.mjs ← corre en orden todo lo que arma las historias de las tres regiones
│   ├── buceo.mjs      ← dónde se bucea, a dónde se baja y por dónde se sale
│   ├── oficios.mjs    ← los que cambian POKéMON, reviven fósiles, la lotería y el inspector de motes
│   ├── partidas.mjs   ← los textos y tablas del SAFARI y del concurso de bichos
│   ├── treta.mjs      ← la CASA TRETA: escondites, habitaciones, preguntas y premios
│   ├── concursos.mjs  ← los CONCURSOS POKéMON, el museo y la LICUABAYAS (datos/concursos.json)
│   ├── bases.mjs      ← las BASES SECRETAS y sus decoraciones (datos/bases.json; lo corre acertijos.mjs)
│   ├── frente.mjs     ← el FRENTE BATALLA y las TIENDAS: rivales, equipos, ases, canje, textos y salas (datos/frente.json)
│   ├── piramide.mjs   ← los pisos de la PIRÁMIDE BATALLA y de la COLINA DESAFÍO, con su gente, salvajes y objetos (lo corre frente.mjs)
│   ├── cinematicas.mjs ← las escenas de la historia, sacadas de los guiones de la ROM (datos/cinematicas.json)
│   ├── linea.mjs      ← la línea del tiempo: recorre la historia de una región en la ROM para saber quién está dónde y cuándo
│   ├── gente.mjs      ← la gente de Kanto y Johto en cada momento (datos/gente.json y los npcs de sus mapas)
│   ├── entrenadoresRom.mjs ← los entrenadores de Kanto y Johto como los trae la ROM (los escribe en proyectos/)
│   ├── detalles.mjs   ← completa los mapas ya sacados: cuevas con salvajes, SURF, pesca, recorridos fijos, agujeros
│   ├── hallazgos.mjs  ← objetos del suelo y escondidos, bayas y gente que regala algo (datos/hallazgos.json)
│   ├── npcsKanto.mjs  ← la gente de los Centros y tiendas de Kanto (sus sprites vienen aparte en la ROM)
│   └── probarAnimaciones.mjs ← corre todas las animaciones sin navegador y saca hojas de cuadros
├── servidor/
│   ├── servidor.mjs   ← HTTP + tiempo real; valida todo
│   ├── peleas.mjs     ← encuentros, retos, turnos con reloj, espectadores, combates de la historia
│   ├── historia.mjs   ← la historia de Mayab por cuenta: pasos, diálogos, equipos de los rivales, zonas cerradas, colectivos, caja; el personaje que toca te ve y viene
│   ├── historias.mjs  ← las historias de Hoenn, Kanto y Johto: lee historia/<región>.json con el mismo motor
│   ├── cinematicas.mjs ← cuándo sale cada escena, con qué sigue y qué da
│   ├── eventos.mjs, hoenn.mjs ← lo que cada región cuida en su historia (el rescate de la Ruta 101 es de Hoenn)
│   ├── hallazgos.mjs  ← recoger objetos, bayas, regalos y pescar
│   ├── legendarios.mjs ← qué equipo pide cada legendario de los mapas
│   ├── mercado.mjs    ← el comercio: ofertas de Pokémon, objetos y dinero entre cuentas (desde la 1.ª medalla)
│   ├── tiendaPk.mjs   ← la tienda de 5 Pokémon y el GTS (pestañas del comercio)
│   ├── casino.mjs     ← el MONEDERO, las fichas, las máquinas y los premios
│   ├── crianza.mjs    ← la GUARDERÍA y los HUEVOS
│   ├── oficios.mjs    ← intercambios con la gente, fósiles, lotería, motes y entrenador original
│   ├── mejoras.mjs    ← vitaminas, IV, habilidad, mentas, caramelos de experiencia, teralitos
│   ├── partidas.mjs, partidas/ ← los juegos con sus reglas aparte: SAFARI, concurso de bichos, FRENTE BATALLA
│   ├── frente/        ← los rivales del FRENTE, el cuadro de la CÚPULA, los caminos de la SIERPE, la PIRÁMIDE, la COLINA y la TORRE DESAFÍO
│   ├── treta.mjs      ← la CASA TRETA
│   ├── concursos.mjs, concursos/ ← CONCURSOS POKéMON, salas de espera, museo, POKéCUBOS
│   ├── licuadora.mjs  ← la LICUABAYAS
│   ├── bases.mjs      ← las BASES SECRETAS
│   ├── evoluciones.mjs ← preguntar antes de evolucionar por nivel
│   ├── vuelo.mjs      ← VUELO: a dónde y qué hace falta
│   ├── acertijos.mjs  ← los acertijos de los gimnasios y las cuevas, uno por jugador
│   ├── rocas.mjs      ← las rocas que se empujan con FUERZA
│   ├── coliseo.mjs    ← la Isla Coliseo: torneos (llave, rings, W.O., anuncios, gradas, salón de campeones)
│   ├── trucos.mjs     ← qué Mega/Z/Dinamax/Tera puedes usar (objeto clave de la historia o medallas)
│   ├── mochila.mjs    ← mochila y dinero de cada cuenta, tiendas, Centros Pokémon, premios y quedarse sin Pokémon
│   ├── entrenadores.mjs ← los entrenadores de sacbés, gimnasios y cuevas: te ven, te retan, su equipo y quién ya fue vencido
│   ├── npcs.mjs       ← dónde está cada NPC; el servidor mueve a los que pasean y gira a los entrenadores
│   ├── cuentas.mjs    ← cuentas: huellas de contraseñas (scrypt), pases, límites de intentos
│   ├── combate/       ← el motor de combate (motor.mjs, efectos.mjs, pokemon.mjs, datos.mjs) y objetos.mjs (mochila, captura, experiencia)
│   ├── social.mjs     ← Pokédex de cada cuenta, conectados, amigos y comercio
│   └── ws.mjs         ← WebSocket mínimo, sin librerías
├── publico/           ← lo que carga el navegador
│   ├── index.html, estilo.css
│   ├── juego.js       ← dibujo del mundo a toda la ventana, movimiento, chat, NPCs, menú
│   ├── apariencia.js  ← partes del personaje según su paleta y cómo cambiarles el color
│   ├── vestuario.js   ← el personaje propio por capas: piezas dibujadas a mano y cómo se apilan
│   ├── dialogo.js     ← parte los textos del juego en pantallas de dos líneas
│   ├── combate.js     ← la ventana de pelea a 240×160: fondo, cajas de PS, cuadro de texto, menús, mochila
│   ├── crecimiento.js ← naturalezas, IV, EV, fórmula de características y experiencia (también la usa el servidor)
│   ├── menus.js       ← el menú de abajo a la derecha: equipo, mochila, Pokédex, mapa, comercio, amigos y ajustes
│   ├── piezas.js      ← piezas de las ventanas: barra de título, iconos, barras de PS, tipos, casillas, movimientos
│   ├── hud.js         ← tu equipo a la izquierda mientras caminas (icono, nivel y PS)
│   ├── movimientos.js ← qué movimientos puede tener cada Pokémon (por nivel y con MT; también lo usa el servidor)
│   ├── iniciales.js   ← la pantalla de iniciales de Quetzal (al final del texto del profesor)
│   ├── region/        ← mayab.svg, el dibujo de la región (si el extractor no pudo sacar el de la ROM)
│   ├── escenaCombate.js ← la escena del juego en la ventana de pelea (animaciones en cola, cambios de forma)
│   ├── lanzamiento.js ← sacar un Pokémon: tu personaje entra, lanza (animación de la ROM) y la Poké Ball vuela en arco; el rival entra y se va
│   ├── gba/           ← memoria, PPU y pegamento sobre los que corre el código traducido
│   ├── animacion.js   ← animaciones aproximadas, por si faltan los datos de datos/anim
│   ├── mochila.js     ← la mochila (B) y las tiendas, como pantallas del juego
│   ├── texto.js       ← escribe con las letras del juego (fuente normal y pequeña)
│   ├── marcos.js      ← dibuja los marcos de ventana en el canvas y da sus imágenes para la página
│   ├── equipo.js      ← la ventana de tu equipo: datos, características, movimientos y caja
│   ├── sonido.js      ← música de fondo en bucle y efectos
│   ├── mercado.js     ← el tablón del comercio (C), con la tienda y el GTS
│   ├── fichas.js      ← la ficha de un Pokémon (comercio y casino) y el perfil de un jugador
│   ├── venta.js       ← a cuánto te compran cada objeto (también los REALES, que en la ROM no valen nada)
│   ├── casino.js      ← la ventana del casino (casinoReglas.js: las reglas, compartidas con el servidor)
│   ├── crianza.js     ← la ventana de la guardería
│   ├── evolucion.js   ← la ventana de evolucionar (Z) o cancelar (X) y la del HUEVO que se abre
│   ├── cinematica.js  ← repite las escenas de la ROM: pasos, cámara, textos y sonidos
│   ├── coliseo.js     ← la ventana del torneo (J) y el espectáculo: anuncios, entrada de los finalistas, campeón, gradas
│   ├── tilesAnimados.js ← las casillas que se mueven (agua, flores...)
│   ├── efectos.js     ← los efectos del campo (hierba, polvo, huellas, salpicaduras)
│   ├── seguidores.js  ← el POKéMON que camina detrás de ti (y de los demás) y la carga de sus sprites
│   ├── clima.js       ← lluvia, nieve, ceniza, niebla... sobre el mapa
│   ├── audio/mp2k.js  ← sintetizador: toca las canciones como el GBA (muestras + canales del Game Boy)
│   ├── audio/trabajador.js ← sintetiza en segundo plano para que el juego no se trabe
│   └── reglas.js      ← reglas compartidas con el servidor (dónde se puede pisar, limpiar texto)
├── pruebas/           ← servidor, cuentas, rutas y NPCs, mundo, combate, crecimiento, social, historia, gba, ventana, foto
├── arte/              ← Potter, Des y Papuha de frente (64×64) y de espaldas (4 cuadros de 64×64), y Des y Papuha en el mapa (18 cuadros de 16×32).
│                         Para actualizar las hojas ejecuta `node herramientas/arte.mjs` (también apunta en el índice a los personajes POKéMON). Reinicia el servidor al añadir personajes.
├── historia/          ← la historia de Mayab: guion para leer (mayab.md), datos (mayab.json), mapas (mundo.json) y lo que se juega (guion.json); y las de Hoenn, Kanto y Johto (<región>.md y <región>.json)
├── cuentas/           ← (se crea solo; no va a git ni se sirve) cuentas.json, con la historia de cada cuenta
└── datos/             ← (se genera; no va a git) mapas, personajes.png, npcs.png, audio/, combate/, pokemon/, anim/, seguidores/
```

- **Mapas:** el extractor encuentra la tabla de mapas de Quetzal (no está donde en Esmeralda),
  descomprime los tilesets y dibuja cada mapa en dos imágenes: **abajo** (suelo, bajo los
  personajes) y **arriba** (copas de árboles, techos), igual que las capas del GBA. Alrededor deja
  24 casillas de margen con lo que el juego mostraría ahí: los mapas conectados (las rutas vecinas,
  como Ruta 104 y Ruta 102 junto a Petalia) y, donde no hay, el borde del mapa. Así una ventana
  grande nunca ve negro. También guarda la colisión y la elevación de cada casilla, las puertas y el
  nombre del lugar.
- **Marcos de ventana:** en la ROM hay una tabla de 20 pares { tiles, paleta }; cada marco son 9
  tiles de 8×8 (esquinas, bordes y centro) seguidos, así que el extractor la busca por esa forma
  (punteros a tiles de 0x120 en 0x120), no por su dirección. Deja una tira en
  `datos/interfaz/marcos.png` para el canvas (carteles, avisos, cuadro de texto, mochila, opciones).
- **Las letras del juego en la página:** las ventanas de la página (equipo, Pokédex, comercio,
  amigos, el menú de entrada, el chat) se escriben con las dos fuentes de la ROM. El extractor las
  convierte a TrueType (`herramientas/fuenteWeb.mjs`: traza el contorno de cada letra pixel por
  pixel) y deja `datos/interfaz/letras.ttf` y `letras-chicas.ttf`. Todo se mide en pixeles del
  juego (`--u` en `estilo.css`, que `juego.js` pone a un múltiplo entero de pixeles de la pantalla)
  para que no salgan borrosas. Sin esos archivos, la página usa las letras del sistema.
- **Música y sonidos:** el juego no guarda audio grabado sino partituras (notas, volumen, tempo)
  e instrumentos (muestras de 8 bits y los canales de onda cuadrada, onda y ruido del Game Boy).
  El extractor copia eso a `datos/audio/` y el navegador lo vuelve a tocar con `audio/mp2k.js`, que imita al
  motor de la GBA con su misma aritmética: el modo de sonido que Quetzal le da al arrancar (13379 Hz, 12 voces,
  leído de la ROM), el eco de su mezclador (lo de hace 6 y 7 cuadros), el eco de las notas al soltarse, las
  prioridades de las voces, la onda del Game Boy una octava abajo, sus volúmenes por pasos y su paneo, y las
  muestras a la frecuencia del mezclador. Las canciones no se bajan de internet: son las de tu ROM.
  Los efectos que pide el código del juego y no los guiones (subir y bajar una estadística, los botes de la
  Poké Ball) se extraen aparte.
  Los navegadores no dejan sonar nada hasta que haces clic o tocas una tecla.
- **Movimiento:** como en el juego, 16 cuadros por casilla caminando y 8 corriendo, a 60 cuadros
  por segundo. No se pisa donde hay colisión ni donde la elevación no coincide (por eso no se
  camina sobre el agua). Dentro de los edificios no se corre.
- **Puertas y salidas:** son los warps de la ROM con las reglas del juego (`field_control_avatar.c`):
  a una puerta se entra empujando hacia arriba (se abre con su animación y su sonido, entras, se
  cierra y la pantalla se va a negro); la alfombra de salida y las escaleras de lado se usan
  empujando hacia donde apuntan; las escaleras de casa y las eléctricas, con solo pisarlas. Al
  llegar miras hacia donde dice el juego y, por una puerta, sales caminando un paso. El navegador
  solo pide «pasar»: el servidor revisa dónde estás, hacia dónde empujas y la elevación, y te
  cambia de mapa. Cada uno ve solo a los de su mapa; el chat y los avisos de entrada llegan a todos.
- **Rutas:** cada mapa guarda con qué mapas se conecta por cada borde y con qué desfase (como
  `fieldmap.c`). Al dar un paso fuera del borde el navegador ya dibuja el otro mapa (el margen de
  la imagen es ese mismo mapa, así que no se nota el cambio) y el servidor revisa que en el otro
  lado se pueda pisar. Los de un mapa te ven irte caminando; los del otro, llegar. Los NPCs de los
  mapas pegados al tuyo también se dibujan y se mueven (el servidor manda dónde andan y avisa de sus
  pasos a quien los puede ver): al cruzar nadie aparece ni desaparece de golpe, solo cuando sale de
  la pantalla.
- **NPCs y carteles:** son los object events y bg events de cada mapa. Se muestran los que se ven
  al empezar una partida nueva (el extractor lee las banderas que pone el guion del inicio del
  juego). Para saber qué dicen, el extractor recorre su guion de la ROM sin ejecutarlo: sigue saltos
  y condiciones con esas banderas, contesta «no» a las preguntas y junta los textos; de los
  entrenadores toma lo que dicen al retarte. Los que pasean los mueve el servidor (dentro de su
  rango, sin pisar paredes ni jugadores) para que todos los vean en el mismo lugar; al hablarles
  se giran hacia ti y se quedan quietos un rato. Todavía no dan objetos, y solo pelean los
  entrenadores de Mayab (ver [ENTRENADORES.md](ENTRENADORES.md)).
- **Cuentas:** la contraseña nunca se guarda ni se escribe en el registro: queda su huella con
  scrypt y una sal al azar por cuenta, y se compara en tiempo constante. Al entrar se da un pase al
  azar (en el archivo solo va su SHA-256) que caduca a los 30 días; hay 5 por cuenta como mucho
  (navegadores distintos). Hay límite de intentos por IP y por cuenta, y de cuentas nuevas por IP
  (3 seguidas). Un nombre que no existe tarda lo mismo y da el mismo error que una contraseña mala.
  Si entras con tu cuenta desde otra ventana, la anterior se cierra. Los colores del personaje se
  revisan (solo `#rrggbb` y zonas 0-7) antes de guardarlos o mandarlos a los demás.
- **El servidor manda:** el navegador avisa cada paso y el servidor comprueba que sea una casilla
  vecina, pisable y que no vaya más rápido que corriendo. Si no, lo regresa a su lugar. El chat y
  los nombres se limpian (sin caracteres de control ni invisibles, con largo máximo), hay límites
  de mensajes por segundo y de tamaño, y nunca se ejecuta nada que mande un cliente. La página
  solo acepta conexiones desde sí misma y tiene una política de seguridad que bloquea scripts de
  fuera. Todo el texto se dibuja en el canvas, nunca como HTML.
- **Peleas en el servidor:** el motor corre solo en el servidor, con su propio azar. El navegador
  únicamente dice qué acción elige (movimiento 1-4, cambio, huir, rendirse y si quiere Mega, Z,
  Dinamax o Tera); el servidor la revisa contra lo que de verdad se puede hacer en ese turno y
  manda de vuelta los textos ya escritos y el estado. Los equipos se validan campo por campo
  (especie, nivel, movimientos que puede tener a ese nivel o con sus MT, habilidad, objeto, teratipo).
  La ventana de pelea, la de equipo y los menús se arman con elementos del DOM y `textContent`,
  nunca con HTML del servidor.
- **Animaciones traducidas:** el código fuente de pokeemerald-expansion 1.13.2 se lee desde una
  carpeta fuera del proyecto y la ROM en su lugar; nada de eso se copia. Los pasos, en orden:

  ```powershell
  node herramientas/traductor/mapear.mjs <rom.gba> <fuente> datos/anim/mapa.json
  node herramientas/traductor/simbolosRom.mjs <fuente> datos/anim/mapa.json <rom.gba> datos/anim/simbolos-rom.json
  node herramientas/traductor/traducir.mjs <fuente> datos/anim/mapa.json datos/anim/motor.js datos/anim/simbolos-rom.json
  node herramientas/romDispersa.mjs --probar
  ```

  `mapear` empareja los guiones de la ROM con los de la fuente: las cuatro tablas de Quetzal
  (937 de movimientos, 849+ son Z y 884+ Maximovimientos; 60 generales, 10 de estado y 8
  especiales) y qué plantilla, rutina y tarea es cada dirección. `simbolosRom` ubica los gráficos
  que la fuente trae como archivos binarios (las Poké Balls salen de la cabecera de la ROM).
  `traducir` genera `motor.js`. `romDispersa` corre todas las animaciones, anota qué bytes de la
  ROM leyeron y guarda solo esos (unos MB) en `rom.bin`; las que usan el azar del juego se corren
  además con varias semillas, porque cada rama puede leer otros datos. Con `--probar` comprueba que
  con ese archivo todo da lo mismo que con la ROM completa. En el navegador el azar se siembra
  distinto en cada combate (como en el juego); las herramientas usan una semilla fija. `node herramientas/probarAnimaciones.mjs 57`
  saca la hoja de cuadros de Surf (`--general`, `--estado`, `--especial`, `--rival`, `--arg=N`;
  `--especial 3 --ball=2 --caso=4` es lanzar una Super Ball que atrapa: caso 0 a 3 son las sacudidas antes de
  escaparse, 4 es atraparlo). `romDispersa` corre las 28 balls con los 5 finales, para que `rom.bin` traiga
  sus gráficos.
- **Nada del cable link:** todo va por la red del navegador. No se toca el puerto serie (SIO) ni
  el modo MPLAYER de Quetzal.

## Pruebas

```powershell
npm test
```

(Es lo mismo que `node --test pruebas/*.test.mjs`.) Son 443:

- 22 del servidor con un mapa inventado (no necesitan la ROM, salvo la de los gritos): contraseña, versión, nombres raros,
  personajes que no existen, pasos tramposos (dos casillas, paredes, agua, puertas, tipos
  inválidos), velocidad, chat con caracteres de control y HTML, spam, mensajes enormes o binarios,
  nombre repetido, servidor lleno, rutas fuera de las carpetas públicas, archivos grandes con gzip y
  que los gritos se sirvan.
- 29 de peleas (usan `datos/combate/`, así que primero hay que extraer; sin eso se saltan): nombres
  en español sin desfase, equipos tramposos, eficacia y orden de los textos, Mega, Z, Dinamax,
  Tera, qué animación lleva cada ataque (normal, Z o Max), huir, cambios, orden de turno, 1000 peleas al azar sin errores, y en el servidor: hierba,
  «Peleando», mirar, retos, límite de espectadores, rendirse, desconexión, reloj del turno y
  mensajes basura; y las dobles: dos órdenes por turno, a quién atacas, los ataques de área y una pelea completa de seis por lado.
- 8 del motor traducido (las que corren animaciones usan `datos/anim/`): la imagen dispersa de la
  ROM, que la ROM no se escriba, Surf, Puño Fuego y Destructor, las animaciones generales, de estado
  y de megaevolución (que cambie el sprite), las que no deben lanzarse, el azar del juego (SFC32) y
  lanzar la Poké Ball (cuatro balls con los cinco finales): sus sonidos en orden, que solo al atraparlo
  pare la música y que la pelea siga en cuanto suena la fanfarria.
- 7 de la ventana de pelea: que los nombres largos vayan con la letra estrecha y el icono de Mega, Dinamax o Tera en el lugar del «Nv»,
  que diga por qué no puedes cambiar de Pokémon, los cuatro puestos de una doble y cómo se elige al rival, qué animación del juego pide cada evento (varias características juntas,
  estados, Drenadoras, clima, cambios de forma, volver a la Ball) y que las claves raras no pidan nada.
- 7 de puertas y salidas con mapas inventados: entrar, salir por la alfombra, escaleras, a dónde
  se llega y quién ve a quién.
- 14 de cuentas: crear, entrar, pase, que ni la contraseña ni el pase queden en el archivo, pases
  caducados, límites de intentos y de cuentas nuevas, archivo roto, colores tramposos, y en el
  servidor: volver con el pase, cambiar de personaje, nombre de cuenta usado por un invitado, la
  misma cuenta en dos ventanas, un personaje propio que los demás ven igual y un servidor sin cuentas.
- 6 del personaje propio: datos tramposos, los 18 cuadros, simetría de frente, que cada opción y
  cada color se note, y diseños al azar.
- 8 de rutas y NPCs con mapas inventados: cruzar el borde y volver (y quién ve qué), no cruzar a
  una pared, a un NPC ni donde no hay mapa, no pisar NPCs, hablarles (solo de frente), que los que
  pasean no salgan de su rango y que los del mapa de al lado lleguen, paseen y avisen a quien los ve.
- 4 de Potter con un chico de mentira: 18 cuadros de 16×32 con colores válidos, que su paleta dé
  piel, bandana, pelo y sudadera por separado, las plantillas del pelo, y que un chico con colores
  que no conoce (otra ROM) se quede sin Potter en vez de salir mal pintado.
- 9 de crecimiento y mochila: naturalezas, la fórmula de características (Garchomp Firme con 252 EV
  en Ataque a nivel 100 tiene 394), límites de IV y EV, las seis curvas de experiencia, la fórmula
  de experiencia, Master Ball, que la captura sea más fácil con poca vida y dormido, equipo lleno,
  Poción, y ganar a un salvaje (experiencia, EV, subir de nivel, el que no peleó gana la mitad y
  Charmander que evoluciona a Charmeleon).
- 6 sociales con un servidor de prueba: amigos (pedir, aceptar, quitar, invitados no), conectados,
  comercio completo con Machoke que evoluciona a Machamp y la Pokédex guardada en la cuenta,
  rechazar y cancelar, y qué pasa si uno se desconecta a media negociación.
- 7 de la historia de Mayab: que todo lo mencionado exista, placeholders declarados, capítulos y
  medallas en orden, gimnasios con tipos distintos y niveles que suben, el inicial del rival, que
  cada Pokémon y objeto esté en tu ROM (y sea del tipo de su gimnasio) y que el mapa de la región
  sea solo dibujo.
- 15 de la historia jugable (usan `datos/`): que cada combate tenga un equipo válido con los tres
  iniciales, que existan todos los personajes y lugares, las páginas de iniciales y el inicial del
  rival (normal o, en las de región, el que le gana al tuyo), despertar en tu cuarto, el capítulo 0
  jugado de verdad (inicial, rival con su música, guardar y volver a entrar), zonas cerradas e
  invitados, colectivos, cooperativo, las reglas del equipo y la caja, la mochila (dinero, tienda,
  Centro Pokémon, medicinas, premio y quedarse sin Pokémon), los entrenadores de los sacbés (te ven,
  caminan, te retan, una vez vencidos ya no), el postjuego, la historia entera de principio a fin y
  que a cada personaje se llegue caminando por lo que ya está abierto en su capítulo.
- 11 de los entrenadores (7 usan `datos/`): la clave, el armador con una región inventada (nombres,
  vista, reglas en orden, avisos), el equipo (a mano, de su reserva ya evolucionado o de los
  salvajes, siempre el mismo), que los de Mayab ya generados no tengan problemas y, jugando, que uno
  de un gimnasio de la ROM te vea desde lejos y pelee (y el navegador sepa su sprite), que uno que gira
  te vea al voltearse, que uno atento te vea aunque le pases por la espalda (y uno normal no) y que a
  un invitado no lo reten.
- 10 del mundo sin servidor: cálculo de los cruces, mostradores, el cuadro de texto, partes y
  colores del personaje, y lectura de guiones y textos con una ROM inventada.
- 5 de las regiones (4 usan `datos/`): cada grupo de mapas en una sola región, las tres completas desde
  su pueblo con sus ciudades y cuevas, las puertas de los tilesets de Rojo Fuego (las 3 de Pueblo Paleta),
  que ninguna puerta ni borde lleve a otra región y que los mapas de Mayab sigan siendo de Mayab.
- 15 de proyectos y entrenadores automáticos (`proyectos.test.mjs`, `poblar.test.mjs`): la revisión de un
  proyecto, el reto y las medallas en el servidor, el editor, y que los automáticos no tapen el paso ni toquen
  lo tuyo.
- 12 de la liga y las regiones juntas (`liga.test.mjs`): SURF, CASCADA, bordillos y el suelo seco en un mapa
  inventado; el recorrido y el camino más barato; que en las tres regiones se llegue a cada gimnasio y a la liga
  en orden con sus MO y transportes; y en un servidor con las tres: elegir región y no salir de ella, el
  teleférico y el bote que pide medallas, el guardia, las salas, perder, ser campeón, salir a media liga,
  CORTE y SURF.
- 7 de los gritos (`gritos.test.mjs`): la tabla de la ROM desde su primera entrada (antes quedaba corrida 251
  lugares y cada Pokémon sonaba con el grito de otro), qué muestra le toca a cada especie y forma, los de internet
  (nombres de archivo, .wav, juntarlos), los modos del juego y, con tus datos, que nadie use el grito de otro.
- **Las tres regiones como en la ROM:** `hoenn`, `kanto` y `johto` (el guion contra los mapas, que nadie tape el paso y la
  historia entera jugada por el protocolo, con sus escenas, hasta el Salón de la Fama), `cierres` (a dónde se llega y a dónde
  no en cada paso, y que una partida guardada en cualquier paso de la versión anterior siga donde iba y llegue hasta el final), `cinematicas` (las 858 escenas se reproducen hasta el final y te dejan donde dicen),
  `cinematicasServidor` (la historia de Hoenn con escenas, el TEAM ROCKET, un entrenador del anime, un legendario que huye y
  vuelve y una puerta cerrada que no se repite sola), `legendarios` (lo que pide cada uno), `encargos` (los favores de Kanto y
  Johto: la MILTANK, KENYA, BAOBA, la familia de los días, los carros de AZALEA...), `hallazgos` (objetos, regalos, bayas,
  tiendas y pesca) y `movimientos` (los recorridos fijos). Véase [la verificación de Hoenn](historia/hoenn.md#comprobación-local).
- **En un navegador de mentiras** (el `juego.js` de verdad sin pantalla; un minuto, a la vez): `navegador`, `navegadorKanto` y
  `navegadorJohto` ven todas las escenas; `navegadorMapas`, `navegadorMapasKanto` y `navegadorMapasJohto` se paran en cada mapa
  con gente o cosas; `navegadorPeleas` cuida que la pelea que sale de una escena se vea, ganes o pierdas, y luego puedas caminar.
  `manejo`, que WASD y las flechas muevan la pelea, la mochila y la tienda, que peleando no camines, y que en el agua, en BICI
  o de POKéMON se te vea como toca.
- 7 de las casillas que se mueven (`tiles.test.mjs`): el intérprete de Thumb (bucles, funciones, ganchos y
  que una función sin fin no cuelgue), qué cuadro toca en cada momento y qué casillas se pintan, que los datos de
  cada mapa quepan en su mapa y, con la ROM, que el tileset de Hoenn anime el agua, la orilla, la cascada y las
  flores.
- 8 del comercio (`mercado.test.mjs`): que se abra con la 1.ª medalla de cualquier región y no se cierre,
  publicar, aceptar (Pokémon, objetos y dinero, los que evolucionan al cambiarse), retirar, los límites, lo que
  no cabe y que todo se guarde con las cuentas y se revise al leerlo; la tienda (5 distintos, uno de cada uno, sin legendarios,
  se renueva cada hora) y el GTS (la espera y que lo bueno traiga bueno).
- 5 del casino (`casino.test.mjs`): cuánto devuelven las máquinas y los tres casinos jugados de verdad; 4 de la guardería
  (`crianza.test.mjs`); 9 de evolucionar o cancelar, y de que ninguna evolución de la ROM sea imposible (`evoluciones.test.mjs`); VUELO y los pasos de bici en las tres regiones
  (`vuelo.test.mjs`) y 3 de las ventanas nuevas (`paneles.test.mjs`).
- 14 de los acertijos (`acertijos.test.mjs`): que los de los gimnasios se puedan resolver (se camina por todos sus estados), que cada quien
  vea los suyos, que con la medalla estén resueltos, el suelo que te lleva y que lo cerrado se diga en la puerta. Otras 16 de
  Kanto, Johto y las cuevas (`acertijosCuevas.test.mjs`): lo mismo, las rocas, la corriente, los paneles y que ningún
  entrenador se quede fuera de su mapa.
- 6 de los intercambios, los fósiles, la LOTERÍA, los motes y el EO (`oficios.test.mjs`).
- 5 de las partidas (`partidas.test.mjs`): el SAFARI y el concurso de bichos enteros, y que se siga tras perder la conexión.
- 4 de los objetos que mejoran y las POKé BALLS (`mejoras.test.mjs`).
- 4 de la CASA TRETA (`treta.test.mjs`): que las ocho habitaciones se puedan resolver y la partida del escondite al premio.
- 8 de los CONCURSOS y la LICUABAYAS (`concursos.test.mjs`) y 4 de las BASES SECRETAS (`bases.test.mjs`): lo de la ROM, las
  reglas y todo jugado con el servidor.
- 13 del FRENTE BATALLA y las TIENDAS (`frente.test.mjs`): lo de la ROM, las reglas del DOJO y del PALACIO en peleas enteras, el
  cuadro de la CÚPULA y cada desafío jugado de principio a fin, con los cortes de conexión. Y 5 de la PIRÁMIDE y la COLINA (`piramide.test.mjs`): que
  a la salida de cada piso siempre se llegue, y los dos desafíos enteros.
- 6 de las ISLAS SETE (`sete.test.mjs`): cuándo zarpa cada barco, la historia de CELIO entera, y que las siete rocas, el triángulo,
  los huecos y las contraseñas se puedan resolver. Y 2 de la TORRE DESAFÍO (`desafio.test.mjs`).
- 7 del BUCEO y de los REGI (`buceo.test.mjs`): dónde se baja y por dónde se sale, que sin la MO no se llegue, las letras del
  braille y el evento completo hasta REGIGIGAS. Y 2 de que nada de lo que manda el servidor al entrar se pierda
  (`enOrden.test.mjs`).
- 15 del POKéMON que te sigue (`seguidores.test.mjs`): que camine detrás a tu paso, que los grandes vayan a dos
  casillas por tu camino, el saltito de cada paso, que cambie de lugar contigo al darte la vuelta, brinque los bordillos, vaya guardado en el agua y al cruzar puertas, sus cuadros de la ROM, el
  formato FFP2, qué sprite le toca a cada especie (y, con la ROM, que todas las que se pueden tener tengan uno) y
  en el servidor: elegir otro o nadie, que los demás lo vean, que quede en la cuenta y que al reordenar siga el mismo.
- 5 de Mega, Z, Dinamax y Tera bloqueadas (`trucos.test.mjs`): que el motor no ofrezca ni acepte las que no
  tienes, cuáles tienes (objeto clave en la historia, medallas en una región, todas de invitado), que los objetos
  existan en la ROM y los den los líderes de Mayab y Hoenn, y que las cuentas de antes los reciban al entrar.
- 17 de las Megas de los líderes (`megas.test.mjs`): que los 24 lleven la suya, la usen en la pelea y esa forma tenga
  dibujo; que salga la última; lo que hacen sus habilidades; que Sombra Trampa diga por qué no puedes cambiar; que nadie
  les quite la piedra; y lo que se rompía: Ida y Vuelta y Voltiocambio de un entrenador, caer por las púas al entrar,
  Forcejeo contra un Fantasma y subir de nivel dinamaximizado.
- 8 de sacar un Pokémon (`lanzamiento.test.mjs`): el chico y la chica de espaldas con su animación de lanzar
  tal cual la ROM, qué cuadro toca en cada momento, entrar, irse y el arco de la Poké Ball con los tiempos del
  juego, el entrenador rival entrando y yéndose, su dibujo (por sprite, por clase o el genérico; casi todos los
  de los proyectos con uno propio), y el camino con el que la historia viene a ti.
- 7 del sintetizador (`mp2k.test.mjs`, con canciones inventadas): la onda del Game Boy una octava abajo de la
  cuadrada, el eco del mezclador a 6 y 7 cuadros (y que el efecto incluya su cola), el eco de las notas, el límite
  y la prioridad de las voces, el canal del Game Boy de la pista más baja, las muestras fijas y el modo de sonido
  leído de m4aSoundInit en una ROM inventada.
- 5 de los Pokémon de la zona (`salvajes.test.mjs`): que UNOWN salga con cualquiera de sus letras, el resumen de una tabla inventada (especies juntas,
  orden, niveles con y sin tu primer Pokémon, tablas que no sirven), que cuadre con 20 000 salvajes que saca
  el servidor en la Ruta 101 y que la tabla de cada mapa extraído sume 100 % con especies que existen.
- 4 de la Pokédex y los movimientos (`pokedex.test.mjs`): «Dónde vive» con mapas inventados (pisos de una
  cueva juntos, orden por región, formas juntas, datos rotos), que `datos/habitat.json` esté al día con los
  mapas, la ficha de un movimiento y su línea de ayuda, y que los 848 movimientos traigan su descripción.
- 15 de los shiny y el panel de admin (`shiny.test.mjs`): la probabilidad (1 de 4096, 1 de 1365 con el
  Amuleto Iris), que el shiny se guarde y no se pueda inventar desde el navegador, el seguidor shiny, los
  tiempos de las estrellas, los colores de los iconos shiny, que la mochila diga cuántos tienes de cada cosa, el
  amuleto (30 minutos de reloj que se suman hasta 4 horas, se compra desde la 3.ª medalla, se gasta al usarlo,
  avisa al acabarse), que solo las cuentas de la lista
  usen el panel, regalar objetos, dinero y POKéMON shiny, ir, traer, curar, sacar, el aviso, la probabilidad
  guardada en el archivo y releída, y el saludo de un admin en un servidor de verdad.
- 18 de la Isla Coliseo (`coliseo.test.mjs`): mosaicos de la ROM, semillas y llaves de 2 a 16 con pases libres, las reglas, los
  rings dentro del campo, el mapa de la isla y el barco de cada región, el equipo al nivel de la regla, las gradas
  grandes, el salón guardado, lo que revisa el navegador y el trofeo; y con un servidor de prueba: el barco solo
  para campeones (ida, quedarse al reconectar y vuelta), la inscripción, un torneo de 4 completo (rings, anuncios
  a todo el servidor, la entrada de los finalistas, gradas y campeón) y el W.O.

## Lo que sigue (ideas)

1. Más efectos raros de movimientos y habilidades, y que las vitaminas, mentas y otros objetos que hoy no hacen nada
   sirvan (hasta entonces, las tiendas especiales no los ofrecen).
2. Los nombres definitivos de los personajes (hoy son placeholders).
3. Más eventos del MMO (los del final de `historia/mayab.md`).
4. La pantalla de equipo del juego (la de ahora es una versión simplificada) y más interiores
   propios (hoy son dos; los demás son los de la ROM).
5. Varias regiones propias como Mayab: elegir región al empezar, no salir de ella hasta vencer su Liga
   y luego el barco a otra con los Pokémon de tu PC.
6. Las animaciones aproximadas (`animacion.js`, solo se usan si falta `datos/anim/`) reconocen 714
   de 1072 plantillas de partículas; las demás usan un movimiento genérico.
