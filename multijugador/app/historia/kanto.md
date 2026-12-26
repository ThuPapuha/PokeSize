# Kanto en Quetzal

39 pasos desde casa hasta el Hall de la Fama. El servidor carga [el guion](kanto.json) con [el proyecto](../proyectos/kanto.json). Entra con cuenta, elige Kanto y sigue el objetivo. Las visitas como invitado sirven para explorar.

## Recorrido

| Capítulo | Objetivos | Líder | Medalla |
|---|---|---|---|
| 0. La hierba alta de Pueblo Paleta | Habla con MAMÁ en PUEBLO PALETA. Ve a la salida norte de PUEBLO PALETA. Elige un compañero en el laboratorio de OAK. Reta a AZUL antes de salir del laboratorio. Recoge el pedido de OAK en la tienda de CIUDAD VERDE, al norte de la RUTA 1. Lleva el paquete al laboratorio de PUEBLO PALETA. |  |  |
| 1. El camino a Plateada | Busca a AZUL al oeste de CIUDAD VERDE, en la RUTA 22. Cruza el BOSQUE VERDE hacia CIUDAD PLATEADA. | LÍDER BROCK | MEDALLA ROCA |
| 2. Los fósiles del Monte Moon | Detén al TEAM ROCKET en el sótano del MONTE MOON. Habla con MIGUEL junto a los fósiles del MONTE MOON. Encuentra a AZUL en el PUENTE PEPITA de la RUTA 24, al norte de CELESTE. Visita la casa de BILL al final de la RUTA 25. Recoge el billete de BILL en su casa. | LÍDER MISTY | MEDALLA CASCADA |
| 3. El S.S. Anne | Sube al S.S. ANNE en CARMÍN. Busca a AZUL junto al camarote del capitán. Ayuda al CAPITÁN en su camarote del S.S. ANNE. | LÍDER LT. SURGE | MEDALLA TRUENO |
| 4. El escondite de Azulona | Entra en la GUARIDA ROCKET bajo el casino de AZULONA. Baja hasta el despacho de GIOVANNI en la GUARIDA ROCKET. | LÍDER ERIKA | MEDALLA ARCOÍRIS |
| 5. El fantasma de Lavanda | Sube al segundo piso de la TORRE POKéMON de LAVANDA. Usa el SCOPE SILPH ante el fantasma que custodia la última escalera. Expulsa al último ROCKET de la cima de la torre. Habla con el SR. FUJI en lo alto de la TORRE POKéMON. Despierta al SNORLAX de la RUTA 12 al sur de LAVANDA. | LÍDER KOGA | MEDALLA ALMA |
| 6. Silph S. A. | Busca a AZUL en el séptimo piso de SILPH S. A., en AZAFRÁN. Libera al presidente en el último piso de SILPH S. A. Habla con el presidente de SILPH S. A. | LÍDER SABRINA | MEDALLA PANTANO |
| 7. Los diarios de Isla Canela | Investiga los diarios de la MANSIÓN POKéMON de ISLA CANELA. Encuentra la LLAVE SECRETA en el sótano de la mansión. | LÍDER BLAINE | MEDALLA VOLCÁN |
| 8. El último líder | Regresa al gimnasio de CIUDAD VERDE. | LÍDER GIOVANNI | MEDALLA TIERRA |
| 9. La Meseta Añil | Cruza de nuevo la RUTA 22 rumbo a la LIGA. Presenta tus medallas al guardia de la RUTA 23. Entra en la LIGA de la MESETA AÑIL. Vence al ALTO MANDO y a AZUL. |  |  |

El orden de la Liga es ALTO MANDO LORELEI → ALTO MANDO BRUNO → ALTO MANDO AGATHA → ALTO MANDO LANCE → CAMPEÓN AZUL.

## Fuente y adaptación

Las fichas de Azul cambian con el inicial rival de Kanto. En la Liga se usan 8630, 8631 y 8632. Para las páginas adicionales del selector se adapta el inicial del rival en los duelos y se usa la primera formación en la Liga. El intercambio de Bill, el Scope Silph, la Poké Flauta y los diarios son pasos de historia. La Master Ball se entrega a la mochila.

Los gráficos, mapas y equipos proceden de la edición española Alpha 9 v1 aportada. El campo `entrenadorRom` identifica la ficha usada en 56 de los 149 puestos del proyecto, incluidos los ocho líderes y las cinco salas de la Liga. El resto conserva entrenadores de apoyo del proyecto. Los equipos de la historia se definen aparte. Los retratos de Kanto se asignaron visualmente en la hoja disponible. Algunos puestos se desplazaron a casillas accesibles.

Los desafíos incluyen diálogos extraídos y adaptaciones en español. Las escenas usan el sistema multijugador de aproximación, diálogo, animación y salida. Los objetos de trama se registran en los pasos. Las MO se entregan con las medallas. El motor elige movimientos y objetos legales. Los encuentros de trama se pueden resolver al vencer o capturar. Los puzles, las secuencias y las ramas de la consola se han simplificado para este motor. La campaña termina tras la Liga.

## Guardados y comprobación

Al ingresar con un progreso anterior se respeta el campeonato, se convierten los nombres de las medallas y se reconstruye el trayecto hasta la última medalla o el hito de introducción. Puede haber que repetir eventos posteriores a esa medalla. La historia anterior se conserva en `proyectos.kanto.historiaAnterior`.

El verificador local compara fichas, niveles, gráficos y eventos. La prueba de alcance recorre las casillas disponibles en cada paso. Las pruebas WebSocket usan cuentas en memoria, sitúan al personaje junto a cada interlocutor y resuelven los combates con equipos de prueba de nivel 100.

```powershell
node herramientas/verificarRegiones.mjs "$HOME/Downloads/PokemonQuetzalSpanishAlpha9v1.gba"
node --test pruebas/kanto.test.mjs pruebas/cierres.test.mjs pruebas/liga.test.mjs
```
