# Hoenn en Quetzal

La aventura empieza en la camioneta de la mudanza, al llegar a Villa Raíz y termina en el Hall de la Fama. El servidor de regiones lee [hoenn.json](hoenn.json) al cargar [el proyecto de Hoenn](../proyectos/hoenn.json). Se juega con cuenta. Los invitados pueden explorar. No hace falta tener la ROM en el servidor.

## Recorrido

| Capítulo | Qué hacer | Medalla |
|---|---|---|
| 0 | Baja de la camioneta y entra en casa para ver la televisión con Mamá. Conoce a tu rival en la casa vecina. Abre la bolsa de Abedul en la Ruta 101, ayúdalo, ve al laboratorio, combate en la Ruta 103 y vuelve por la Pokédex. | |
| 1 | Conoce a Blasco, defiende a Devon en el Bosque Petalia y reta a Petra. Recupera a Peeko y las piezas en el Túnel Fervergal. Sube a ver al Sr. Peñas en Devon. | Piedra |
| 2 | Zarpa con el Sr. Arenque en la Ruta 104. Reta a Marcial y entrega la carta a Máximo al fondo de Cueva Granito. | Puño |
| 3 | Habla con Peeko en Azuliza. Desde la Ruta 109 ve al astillero y al Museo Oceánico de Portual. Después te esperan tu rival, Blasco y Erico. | Dinamo |
| 4 | Busca a Cozmo en Cascada Meteoro. Regresa al teleférico de la Ruta 112. Derrota a Tatiano y Magno en el Monte Cenizo y baja a Lavacalda por el Desfiladero. | Calor |
| 5 | Vuelve a Petalia y cumple la promesa de combatir con Norman. | Equilibrio |
| 6 | Cruza la Ruta 118 con Surf. Libera el Instituto Meteorológico y combate en la Ruta 119. Busca a Máximo y Kecleon en la Ruta 120 antes de retar a Alana. | Pluma |
| 7 | Encuentra a tu rival en Calagua. Consigue el Signo Magma en el Monte Pírico y vuelve al Desfiladero. Tras el despertar de Groudon, ve al puerto de Portual, la Guarida Aqua y el gimnasio de Vito y Leti. | Mente |
| 8 | Ayuda a Máximo en el Centro Espacial y visita su casa. El buceador de la Ruta 128 te lleva a la Caverna Abisal, donde te espera Aquiles. | |
| 9 | Emerge y toma la barca de Algaria. Habla con Máximo en Arrecípolis y con Plubio en la Cueva Ancestral. El guía de Oromar te lleva al Pilar Celeste. Despierta a Rayquaza, vuelve al lago y reta a Galano. | Lluvia |
| 10 | Remonta la cascada de Colosalia y acepta el desafío de Blasco en Calle Victoria. | |
| 11 | Enseña las ocho medallas en la Liga. Vence a Sixto, Fátima, Nívea, Dracón y Plubio. | Hall de la Fama |

## Cómo se adaptó la fuente

La referencia local es la edición española Alpha 9 v1. [verificarHoenn.mjs](../herramientas/verificarHoenn.mjs) lee los eventos de objeto incluso si una bandera los oculta al principio. Compara los registros de entrenadores con la tabla de 32 bytes en 0x51c240, los gráficos de los mapas, los ocho mensajes de medalla y una muestra de diálogos. El archivo de entrada se abre solo para lectura.

- El proyecto lleva a los 393 entrenadores de rutas, cuevas y gimnasios de la ROM, los ocho líderes y las cinco salas de la Liga. Se conservaron las claves de los puestos que ya existían, para que quien los venció los siga teniendo vencidos. Los adversarios de la historia van aparte.
- Para Norman y Plubio se identificaron las fichas 269 y 335 y sus diálogos de reto por separado. El recorrido parcial de guiones no alcanza sus combates al inicio. Los líderes usan las fichas 265 a 272 y el Alto Mando las 261 a 264. Se conservan las especies y niveles de estas fichas. El Greninja de Plubio usa la forma seleccionable. Los movimientos se filtran por legalidad y se mantienen objetos, naturalezas y mecánicas del motor multijugador. Los ocho líderes megaevolucionan con la piedra que les da la ROM (las de Petra y Marcial son las de su revancha: en el primer combate no llevan).
- La Ruta 103 contiene ramas distintas de Aura y Bruno. Se seleccionan equipos de sus fichas según el personaje y el inicial rival. Con las páginas adicionales de Quetzal se usa una formación adaptada si el inicial rival no es del trío de Hoenn. No se intenta deducir toda la configuración de dificultad de la partida original.
- La historia son 62 pasos con las escenas de la ROM: [hoenn-cinematicas.json](hoenn-cinematicas.json) dice qué guion es cada una y `herramientas/cinematicas.mjs` lo sigue sin ejecutarlo. Alrededor están las escenas sueltas (los entrenadores del anime, el TEAM ROCKET, los legendarios parados en los mapas), los objetos, las bayas y los regalos. Las MO de campo se reciben con las medallas. A las ciudades visitadas se vuelve con VUELO, como en el juego (los LATIOS que llevaban de una a otra se quitaron).
- Vito y Leti presentan un equipo compartido en combate individual. El combate del Centro Espacial se resuelve contra Magno. Buceo y la subida al Pilar Celeste se adaptaron como viajes con retorno. Los mapas 24.27 a 24.36 ya estaban extraídos y ahora pertenecen a Hoenn. La campaña no obliga a capturar a los tres legendarios.
- La receta de población describe los gimnasios y transportes. El proyecto guardado es la fuente de los equipos en juego. `herramientas/poblar.mjs` no corre sobre él, porque reemplazaría a los entrenadores de la ROM: para experimentar, usa otro nombre de proyecto.

## Llegada y Ruta 101

La mudanza usa el interior 25.40, las cajas y el gráfico exterior de la camioneta. Cada navegador representa la llegada delante de la casa. Si se interrumpe antes de hablar, Mamá sigue disponible dentro. El reloj se menciona en la conversación y no requiere ajustar la hora del sistema.

La persecución se activa después de conocer al vecino. En la Ruta 101, Abedul y Zigzagoon corren sobre el claro de hierba. La orden de música del guion en 0x2d0ced indica el tema 410. La pista procede del banco de la ROM aportada. Salir del mapa o terminar el rescate devuelve el ambiente de la zona. La bolsa abre el selector de iniciales y después se reta a Zigzagoon. El movimiento de la persecución es local, los puntos de interacción y el combate se resuelven en el servidor.

## Partidas anteriores

Las cuentas que ya vieron la mudanza en la primera adaptación no repiten la televisión. La nueva historia se identifica como `quetzal-a9`. Al jugar con un avance anterior, se reconoce el campeonato, la última medalla o los hitos del prólogo. Se reconstruyen los pasos necesarios para las puertas y viajes. Las medallas que llevaban el nombre de la ciudad se reconocen con su nombre nuevo. Al guardar se conserva el bloque anterior en `proyectos.hoenn.historiaAnterior`. El equipo, la caja y los demás proyectos siguen en sus campos habituales. Puede ser necesario repetir escenas posteriores a la última medalla. No hay conversión masiva de cuentas.

## Comprobación local

Desde la carpeta de la aplicación, con los datos ya extraídos, se pueden repetir las comprobaciones.

```powershell
node herramientas/verificarHoenn.mjs "$HOME/Downloads/PokemonQuetzalSpanishAlpha9v1.gba"
node --test pruebas/hoenn.test.mjs pruebas/cierres.test.mjs pruebas/liga.test.mjs
```

La prueba de alcance recorre el grafo de casillas, puertas, MO y viajes del mapa para cada estado. La prueba WebSocket usa cuentas en memoria, coloca al jugador junto a cada interlocutor y usa un equipo de nivel 100 para resolver los combates. Comprueba la secuencia, el guardado, las ocho medallas, las cinco salas y el reingreso. No mide la dificultad de una partida a nivel natural ni sustituye una prueba visual.
