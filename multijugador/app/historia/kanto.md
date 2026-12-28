# Kanto en Quetzal

42 pasos desde tu casa hasta el Salón de la Fama, con las escenas, la gente, los entrenadores y los objetos de la ROM. El servidor carga [el guion](kanto.json) con [el proyecto](../proyectos/kanto.json); qué guion de la ROM es cada escena está en [kanto-cinematicas.json](kanto-cinematicas.json). Entra con cuenta, elige Kanto y sigue el objetivo. De invitado se puede explorar.

## Recorrido

| Capítulo | Objetivos | Líder | Medalla |
|---|---|---|---|
| 0. La hierba alta de Pueblo Paleta | Habla con MAMÁ en PUEBLO PALETA. El PROF. OAK te busca. Sal de PUEBLO PALETA por el norte. Elige un compañero en el laboratorio de OAK. Reta a AZUL antes de salir del laboratorio. Recoge el pedido de OAK en la tienda de CIUDAD VERDE, al norte de la RUTA 1. Lleva el paquete al laboratorio de PUEBLO PALETA. |  |  |
| 1. El camino a Plateada | Busca a AZUL al oeste de CIUDAD VERDE, en la RUTA 22. Cruza el BOSQUE VERDE hacia CIUDAD PLATEADA. | LÍDER BROCK | MEDALLA ROCA |
| 2. Los fósiles del Monte Moon | Detén al TEAM ROCKET en el sótano del MONTE MOON. Habla con MIGUEL junto a los fósiles del MONTE MOON. Encuentra a AZUL al norte de CIUDAD CELESTE, camino del PUENTE PEPITA. Visita la casa de BILL al final de la RUTA 25. Usa el PC de la casa de BILL para poner en marcha el separador celular. Recoge el billete de BILL en su casa. | LÍDER MISTY | MEDALLA CASCADA |
| 3. El S.S. Anne | Sube al S.S. ANNE en CARMÍN. Busca a AZUL junto al camarote del capitán. Ayuda al CAPITÁN en su camarote del S.S. ANNE. | LÍDER LT. SURGE | MEDALLA TRUENO |
| 4. El escondite de Azulona | Investiga el cartel del CASINO ROCKET de AZULONA: un ROCKET lo vigila. Busca al ROCKET que tiene la LLAVE del ASCENSOR en el último sótano de la GUARIDA ROCKET. Usa el ascensor de la GUARIDA ROCKET para llegar al despacho de GIOVANNI. | LÍDER ERIKA | MEDALLA ARCOÍRIS |
| 5. El fantasma de Lavanda | Sube al segundo piso de la TORRE POKéMON de LAVANDA. Usa el SCOPE SILPH ante el fantasma que custodia la última escalera. Expulsa al último ROCKET de la cima de la torre. Habla con el SR. FUJI en lo alto de la TORRE POKéMON. Despierta al SNORLAX de la RUTA 12 al sur de LAVANDA. | LÍDER KOGA | MEDALLA ALMA |
| 6. Silph S. A. | Los guardias de AZAFRÁN tienen sed. Pide TÉ a la anciana de la MANSIÓN AZULONA. Busca a AZUL en el séptimo piso de SILPH S. A., en AZAFRÁN. Libera al presidente en el último piso de SILPH S. A. Habla con el presidente de SILPH S. A. | LÍDER SABRINA | MEDALLA PANTANO |
| 7. Los diarios de Isla Canela | Lee los diarios que dejaron en la MANSIÓN POKéMON de ISLA CANELA. Encuentra la LLAVE SECRETA en el sótano de la MANSIÓN POKéMON. | LÍDER BLAINE | MEDALLA VOLCÁN |
| 8. El último líder | El líder ha vuelto: regresa a CIUDAD VERDE. | LÍDER GIOVANNI | MEDALLA TIERRA |
| 9. La Meseta Añil | Cruza de nuevo la RUTA 22 rumbo a la LIGA. Muestra tus ocho medallas a los guardias de la RUTA 23. Entra en la LIGA de la MESETA AÑIL. Vence al ALTO MANDO y a AZUL. |  |  |

La Liga va así: ALTO MANDO LORELEI → ALTO MANDO BRUNO → ALTO MANDO AGATHA → ALTO MANDO LANCE → CAMPEÓN AZUL.

## Las ISLAS SETE

Con la MEDALLA VOLCÁN, BILL te busca en ISLA CANELA y te lleva a ISLA PRIMA. No cuentan para los capítulos: su objetivo sale debajo del principal y se pueden dejar para después.

1. Lleva el METEORITO a los RECREATIVOS de ISLA SECUNDA. PEDRITA no ha vuelto: echa a los MOTORISTAS de ISLA TERA y búscala en el BOSQUE BAYA. De vuelta en ISLA PRIMA, BILL y CELIO terminan por ahora.
2. Siendo CAMPEÓN, CELIO pide dos piedras. El RUBÍ está en el fondo del MT. ASCUAS; al entregarlo, el barco llega también a ISLA QUARTA, INTA, EXTA y SÉTIMA.
3. El ZAFIRO está en la CUEVA PUNTEADA (VALLE RUINAS, ISLA EXTA), pero se lo llevan: hay que recuperarlo en el ALMACÉN ROCKET del PRADO ISLA INTA, con dos contraseñas. LORELEI pide ayuda en la CUEVA GLACIADA de ISLA QUARTA.

Además: las siete rocas de la LLAVE SETE, que despiertan a los UNOWN de las RUINAS SETE; ROCA OMBLIGO (LUGIA y HO-OH) e ISLA ORIGEN (DEOXYS), con los tickets que vende el tendero de ISLA SECUNDA; los legendarios que la ROM reparte por las islas, y la TORRE DESAFÍO, que en la ROM no está terminada y aquí es propia.

## Cómo se adaptó la fuente

Todo sale de la edición española Alpha 9 v1 aportada, que solo se lee. `herramientas/linea.mjs` recorre la historia en el orden de aquí corriendo en papel los guiones de la ROM; de ahí salen la gente (`herramientas/gente.mjs`) y los entrenadores (`herramientas/entrenadoresRom.mjs`) de cada momento.

- **Gente**: 748 personas que están siempre igual y 177 que aparecen, se mueven, dicen otra cosa o se van según por dónde vas. En la torre de LAVANDA, SILPH S. A. y la GUARIDA ROCKET, los ROCKET se van cuando toca.
- **Entrenadores**: 417 de rutas, cuevas y gimnasios en su sitio, con su equipo, su foto y sus palabras (14 parejas, que pelean en doble si llevas dos POKéMON), más los 8 líderes y las 5 salas de la Liga, que conservan el equipo de `herramientas/dificultad.mjs`. Los ocho megaevolucionan con la piedra que les da la ROM; a BROCK se le suma por eso el BARBARACLE de su equipo difícil.
- **AZUL** lleva el inicial que le gana al tuyo, con las fichas de la ROM; si elegiste uno de otra página, se adapta el suyo en los duelos.
- **Objetos**: 167 POKé BALLS del suelo (dos de la CENTRAL ENERGÍA son ELECTRODE), 171 escondidos, 34 personas que regalan algo, 19 tiendas con su propia lista y las 3 máquinas de la azotea de AZULONA.
- **Favores**: los ayudantes del PROF. OAK (cuentan las especies de KANTO que tienes), la niña con sed, el BONO de la BICI, la DENTADURA del GUARDA de FUCSIA, el EEVEE de AZULONA, los HITMON del DOJO, el LAPRAS de SILPH, el vendedor de MAGIKARP y el TÉ para los guardias de AZAFRÁN.
- **Ascensores** de la GUARIDA ROCKET (con su LLAVE), SILPH y los grandes almacenes; el S.S. ANNE zarpa después de ayudar al CAPITÁN.
- **Legendarios**: 120 parados por los mapas, cada uno con lo que pide la ROM a tu equipo (ver `servidor/legendarios.mjs`), y los que salen de un sueño: MEW, DARKRAI y ARCEUS.
- **Después de la Liga**: el trío del TEAM ROCKET aparece en CIUDAD AZAFRÁN (se le gana una vez y deja un PIKACHU con gorra) y MAGNO y AQUILES esperan con sus Prismas. El barco de la ISLA COLISEO sale de CARMÍN.

Las MO se entregan con las medallas y piden las de la ROM: CORTE 2, FUERZA 4, SURF 5, GOLPE ROCA 6 y CASCADA 7.

## Lo que no está

La gente del cable link, los juegos de los RECREATIVOS de ISLA SECUNDA y el BUSCAOBJETOS. Las tiendas especiales no ofrecen los objetos que aquí todavía no hacen nada.

## Guardados y comprobación

Al entrar con un avance de antes se respeta el campeonato y se busca la última medalla o el último hito del principio; desde ahí sigue la historia, así que puede tocar repetir algo de después de esa medalla. Los pasos nuevos que quedan antes de donde vas no te hacen retroceder. Los entrenadores que ya venciste siguen vencidos si son los mismos de la ROM. La historia anterior se conserva en `proyectos.kanto.historiaAnterior`.

```powershell
node herramientas/verificarRegiones.mjs "$HOME/Downloads/PokemonQuetzalSpanishAlpha9v1.gba"
node --test pruebas/kanto.test.mjs pruebas/cierres.test.mjs pruebas/liga.test.mjs pruebas/encargos.test.mjs
node --test pruebas/navegadorKanto.test.mjs pruebas/navegadorMapasKanto.test.mjs
```

La primera compara equipos, niveles y sitios con las tablas de la ROM. Las demás recorren los mapas en cada paso, juegan la historia entera por el protocolo con equipos de nivel 100 (no miden la dificultad) y ven todas las escenas en un navegador de mentiras.
