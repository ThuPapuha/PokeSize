# Johto en Quetzal

56 pasos desde tu casa hasta el Salón de la Fama, con las escenas, la gente, los entrenadores y los objetos de la ROM. El servidor carga [el guion](johto.json) con [el proyecto](../proyectos/johto.json); qué guion de la ROM es cada escena está en [johto-cinematicas.json](johto-cinematicas.json). Entra con cuenta, elige Johto y sigue el objetivo. De invitado se puede explorar.

## Recorrido

| Capítulo | Objetivos | Líder | Medalla |
|---|---|---|---|
| 0. El encargo del profesor Elm | Baja con MAMÁ en tu casa de PUEBLO PRIMAVERA. Baja con MAMÁ: tiene un recado para ti. El PROF. ELM te busca. Ve a su laboratorio de PUEBLO PRIMAVERA. Elige un compañero de la mesa del PROF. ELM. Visita al SR. POKéMON en su casa, al norte de CEREZO, en la RUTA 30. Vuelve al laboratorio de ELM. En CIUDAD CEREZO, alguien te corta el paso. Regresa al laboratorio de ELM con el HUEVO. |  |  |
| 1. La Torre Bellsprout | Sube a la cima de la TORRE BELLSPROUT de MALVA. | LÍDER PEGASO | MEDALLA CÉFIRO |
| 2. El Pozo Slowpoke | Busca a CÉSAR en su casa de PUEBLO AZALEA. Baja al POZO SLOWPOKE y detén a PROTÓN. | LÍDER ANTÓN | MEDALLA COLMENA |
| 3. Del Encinar a Trigal | Ve hacia la salida oeste de AZALEA. Atrapa al FARFETCH’D del aprendiz en el ENCINAR: acércate por detrás, sin que te oiga. Vuelve con el aprendiz, a la entrada del ENCINAR. Responde el concurso de la TORRE RADIO de CIUDAD TRIGAL. | LÍDER BLANCA | MEDALLA PLANICIE |
| 4. El árbol que se movía | Pide a la florista de CIUDAD TRIGAL una REGADERA. Riega el árbol extraño en la RUTA 36. Entra en la TORRE QUEMADA de CIUDAD IRIS. Baja al sótano y acércate a los tres POKéMON. | LÍDER MORTI | MEDALLA NIEBLA |
| 5. La luz del faro | Sube al FARO DE OLIVO y busca a YASMINA junto a la luz. Cruza el mar y pide la medicina en la farmacia de CIUDAD ORQUÍDEA. | LÍDER ANÍBAL | MEDALLA TORMENTA |
| 6. Amphi vuelve a brillar | Lleva la POCIÓN SECRETA a AMPHI, en el FARO DE OLIVO. | LÍDER YASMINA | MEDALLA MINERAL |
| 7. La señal de Caoba | Investiga al GYARADOS rojo del LAGO DE LA FURIA, al norte de CAOBA. Habla con LANCE en la orilla del lago. Reúnete con LANCE en la tienda de PUEBLO CAOBA. Baja a la GUARIDA ROCKET y busca al jefe en el tercer sótano: solo él sabe la contraseña. Dile la contraseña a la puerta del segundo sótano de la GUARIDA ROCKET. Entra en la sala del transmisor, en el segundo sótano de la GUARIDA ROCKET. Debilita a los tres ELECTRODE que alimentan el generador. La señal se apagó. Vuelve con LANCE. | LÍDER FREDO | MEDALLA GLACIAR |
| 8. La llamada del Team Rocket | ¡ELM llama! Regresa a la TORRE RADIO de TRIGAL y busca al director. Abre la puerta del SUBTERRÁNEO de TRIGAL con la LLAVE SÓTANO y busca al DIRECTOR. Libera al DIRECTOR en el almacén subterráneo de TRIGAL. Cruza la persiana de la TORRE RADIO. Sube hasta el estudio de emisión y frena a ARIANA. Interrumpe el mensaje de ARCHER en lo alto de la TORRE RADIO. Atraviesa la RUTA HELADA en dirección a ENDRINO. Hay alguien atascado en el hielo. Reta a DÉBORA en el gimnasio de CIUDAD ENDRINO. DÉBORA no quiere darte la medalla. Responde al MAESTRO en la GUARIDA DRAGÓN, al norte de ENDRINO. | LÍDER DÉBORA | MEDALLA DRAGÓN |
| 9. El arcoíris sobre Iris | El PROF. ELM tiene algo para ti en su laboratorio de PUEBLO PRIMAVERA. Las CHICAS KIMONO te esperan en el TEATRO DE DANZA de CIUDAD IRIS. Sube a lo alto de la TORRE CAMPANA de CIUDAD IRIS con la CAMPANA CLARA. Acércate a HO-OH en lo alto de la TORRE CAMPANA. Lleva la CAMPANA OLEAJE al fondo de las ISLAS REMOLINO, en el mar entre OLIVO y ORQUÍDEA. Acércate a LUGIA en el fondo de las ISLAS REMOLINO. Haz SURF al este de PUEBLO PRIMAVERA hacia la LIGA. Busca a SILVER antes de salir de la CALLE VICTORIA. Entra en la LIGA de la MESETA AÑIL. Vence al ALTO MANDO y a LANCE. |  |  |

La Liga va así: ALTO MANDO MENTO → ALTO MANDO KOGA → ALTO MANDO BRUNO → ALTO MANDO KAREN → CAMPEÓN LANCE.

## Cómo se adaptó la fuente

Todo sale de la edición española Alpha 9 v1 aportada, que solo se lee. `herramientas/linea.mjs` recorre la historia en el orden de aquí corriendo en papel los guiones de la ROM; de ahí salen la gente (`herramientas/gente.mjs`) y los entrenadores (`herramientas/entrenadoresRom.mjs`) de cada momento.

- **Gente**: 608 personas que están siempre igual y 297 que cambian con la historia: los ROCKET de la TORRE RADIO, los SLOWPOKE que vuelven a AZALEA, MAMÁ y ELM según lo que lleves.
- **Entrenadores**: 216 de rutas, cuevas y gimnasios en su sitio, con su equipo, su foto y sus palabras (5 parejas, que pelean en doble si llevas dos POKéMON), más los 8 líderes y las 5 salas de la Liga, que conservan el equipo de `herramientas/dificultad.mjs`. Los ocho megaevolucionan con la piedra que les da la ROM, menos PEGASO (allí solo lleva una en su equipo difícil, para un PIDGEOT; aquí es para su SKARMORY) y DÉBORA (GARCHOMPITA en vez de GARCHOMPITA Z).
- **SILVER** lleva el inicial que le gana al tuyo, con las fichas de la ROM; si elegiste uno de otra página, se adapta el suyo en los duelos.
- **Objetos**: 194 POKé BALLS del suelo, 20 árboles de bayas, 28 personas que regalan algo, 20 tiendas con su propia lista y 14 máquinas de bebidas.
- **Favores**: el FARFETCH’D del ENCINAR (hay que llegarle por detrás), la MILTANK enferma, KENYA, el SHUCKLE, el ROTOM, el DRATINI de la GUARIDA DRAGÓN, el HUEVO RARO, el SWINUB que evoluciona en la RUTA HELADA, los cuatro POKéMON que BAOBA quiere ver, el coleccionista de MAGIKARP, la familia de los días de la semana, la ESCAMA ROJA del SR. POKéMON y los paneles de las RUINAS ALFA, donde sale UNOWN con cualquiera de sus letras.
- **Los carros** del gimnasio de AZALEA, el ascensor de los almacenes de TRIGAL, los remolinos (se cruzan con la séptima medalla, como en la ROM), la LLAVE SÓTANO y las alarmas de la GUARIDA ROCKET de CAOBA.
- **Legendarios**: HO-OH y LUGIA son parte de la historia; otros 103 esperan parados por los mapas, cada uno con lo que pide la ROM a tu equipo (ver `servidor/legendarios.mjs`), con la VASIJA de HOOPA y el túnel de DUDUNSPARCE que lleva a ARCEUS.
- **Después de la Liga**: ROJO, SILVER otra vez, el trío del TEAM ROCKET en CIUDAD TRIGAL (se le gana una vez y deja un PIKACHU con gorra) y MAGNO y AQUILES con sus Prismas. El barco de la ISLA COLISEO sale de CIUDAD OLIVO.

Las MO se entregan con las medallas y piden las de la ROM: GOLPE ROCA 1, CORTE 2, FUERZA 3, SURF 4, TORBELLINO 7 y CASCADA 8.

## Lo que no está

El viaje en el tiempo con CELEBI y GIOVANNI que la ROM abre después de la Liga, el concurso de bichos, el casino y sus premios, la gente del cable link, el HUEVO de ARCEUS de ELM, la FRONTERA BATALLA y andar en la BICI. Las tiendas especiales no ofrecen las vitaminas, mentas y otros objetos que aquí todavía no hacen nada.

## Guardados y comprobación

Al entrar con un avance de antes se respeta el campeonato y se busca la última medalla o el último hito del principio; desde ahí sigue la historia, así que puede tocar repetir algo de después de esa medalla. Los pasos nuevos que quedan antes de donde vas no te hacen retroceder. Los entrenadores que ya venciste siguen vencidos si son los mismos de la ROM. La historia anterior se conserva en `proyectos.johto.historiaAnterior`.

```powershell
node herramientas/verificarRegiones.mjs "$HOME/Downloads/PokemonQuetzalSpanishAlpha9v1.gba"
node --test pruebas/johto.test.mjs pruebas/cierres.test.mjs pruebas/liga.test.mjs pruebas/encargos.test.mjs
node --test pruebas/navegadorJohto.test.mjs pruebas/navegadorMapasJohto.test.mjs
```

La primera compara equipos, niveles y sitios con las tablas de la ROM. Las demás recorren los mapas en cada paso, juegan la historia entera por el protocolo con equipos de nivel 100 (no miden la dificultad) y ven todas las escenas en un navegador de mentiras.
