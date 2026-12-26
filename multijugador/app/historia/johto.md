# Johto en Quetzal

43 pasos desde casa hasta el Hall de la Fama. El servidor carga [el guion](johto.json) con [el proyecto](../proyectos/johto.json). Entra con cuenta, elige Johto y sigue el objetivo. Las visitas como invitado sirven para explorar.

## Recorrido

| Capítulo | Objetivos | Líder | Medalla |
|---|---|---|---|
| 0. El encargo del profesor Elm | Baja a hablar con MAMÁ en PUEBLO PRIMAVERA. Ve al laboratorio de ELM en PUEBLO PRIMAVERA. Visita al SR. POKéMON en la casa del norte de la RUTA 30. Vuelve por CEREZO hacia la RUTA 29. Un chico pelirrojo te corta el paso. Regresa al laboratorio de ELM con el huevo. |  |  |
| 1. La Torre Bellsprout | Sube a la cima de la TORRE BELLSPROUT de MALVA. | LÍDER PEGASO | MEDALLA CÉFIRO |
| 2. El Pozo Slowpoke | Busca a CÉSAR en PUEBLO AZALEA. Baja al POZO SLOWPOKE y detén a PROTÓN. | LÍDER ANTÓN | MEDALLA COLMENA |
| 3. Del Encinar a Trigal | Ve hacia la salida oeste de AZALEA. Busca al FARFETCH’D perdido en el ENCINAR. Pásate por la TORRE RADIO de CIUDAD TRIGAL. | LÍDER BLANCA | MEDALLA PLANICIE |
| 4. El árbol que se movía | Pide a la florista de TRIGAL una REGADERA. Riega el árbol extraño en la RUTA 36. Entra en la TORRE QUEMADA de CIUDAD IRIS. Baja al sótano y acércate a los tres POKéMON. | LÍDER MORTI | MEDALLA NIEBLA |
| 5. La luz del faro | Sube al FARO DE OLIVO y busca a YASMINA junto a la luz. Cruza el mar y pide la medicina en CIUDAD ORQUÍDEA. | LÍDER ANÍBAL | MEDALLA TORMENTA |
| 6. Amphi vuelve a brillar | Lleva la POCIÓN SECRETA a AMPHI, en el FARO DE OLIVO. | LÍDER YASMINA | MEDALLA MINERAL |
| 7. La señal de Caoba | Investiga al GYARADOS rojo del LAGO DE LA FURIA, al norte de CAOBA. Habla con LANCE en la orilla del lago. Pide a LANCE que te abra el paso en la tienda de CAOBA. Busca a PETREL en el tercer sótano. Reúnete con LANCE en la sala del transmisor del segundo sótano. Desconecta el generador junto a LANCE. | LÍDER FREDO | MEDALLA GLACIAR |
| 8. La llamada del Team Rocket | ¡ELM llama! Regresa a la TORRE RADIO de TRIGAL y busca al director. Enseña la llave al OPERARIO en el subterráneo de TRIGAL y busca a PLATA. Libera al DIRECTOR en el almacén subterráneo de TRIGAL. Cruza la persiana de la TORRE RADIO. Sube hasta el estudio de emisión y frena a ARIANA. Interrumpe el mensaje de ARCHER en lo alto de la TORRE RADIO. Atraviesa la RUTA HELADA en dirección a ENDRINO. Busca al maestro en la GUARIDA DRAGÓN al norte de ENDRINO. | LÍDER DÉBORA | MEDALLA DRAGÓN |
| 9. El arcoíris sobre Iris | Sube a la TORRE CAMPANA de CIUDAD IRIS con el ALA ARCOÍRIS. Acércate a HO-OH en lo alto de la TORRE CAMPANA. Busca a PLATA antes de salir de la CALLE VICTORIA. Entra en la LIGA de la MESETA AÑIL. Vence al ALTO MANDO y a LANCE. |  |  |

El orden de la Liga es ALTO MANDO MENTO → ALTO MANDO KOGA → ALTO MANDO BRUNO → ALTO MANDO KAREN → CAMPEÓN LANCE.

## Fuente y adaptación

Los encuentros con Plata adaptan el último integrante a la elección del jugador. En Caoba, Lance conecta la tienda con la guarida después del lago. En Trigal, un operario abre el subterráneo tras la pelea contra el falso director. Ambos tienen viaje de regreso. Esos enlaces sustituyen puertas que el mapa exportado no activa. El Gyarados del lago se presenta en su forma variocolor. La prueba de la Guarida Dragón se hace antes del reto de Débora. El encuentro con Ho-Oh forma parte del trayecto a la Liga.

Los gráficos, mapas y equipos proceden de la edición española Alpha 9 v1 aportada. El campo `entrenadorRom` identifica la ficha usada en 51 de los 149 puestos del proyecto, incluidos los ocho líderes y las cinco salas de la Liga. El resto conserva entrenadores de apoyo del proyecto. Los equipos de la historia se definen aparte. Los retratos de Kanto se asignaron visualmente en la hoja disponible. Algunos puestos se desplazaron a casillas accesibles.

Los desafíos incluyen diálogos extraídos y adaptaciones en español. Las escenas usan el sistema multijugador de aproximación, diálogo, animación y salida. Los objetos de trama se registran en los pasos. Las MO se entregan con las medallas. El motor elige movimientos y objetos legales. Los encuentros de trama se pueden resolver al vencer o capturar. Los puzles, las secuencias y las ramas de la consola se han simplificado para este motor. La campaña termina tras la Liga.

## Guardados y comprobación

Al ingresar con un progreso anterior se respeta el campeonato, se convierten los nombres de las medallas y se reconstruye el trayecto hasta la última medalla o el hito de introducción. Puede haber que repetir eventos posteriores a esa medalla. La historia anterior se conserva en `proyectos.johto.historiaAnterior`.

El verificador local compara fichas, niveles, gráficos y eventos. La prueba de alcance recorre las casillas disponibles en cada paso. Las pruebas WebSocket usan cuentas en memoria, sitúan al personaje junto a cada interlocutor y resuelven los combates con equipos de prueba de nivel 100.

```powershell
node herramientas/verificarRegiones.mjs "$HOME/Downloads/PokemonQuetzalSpanishAlpha9v1.gba"
node --test pruebas/johto.test.mjs pruebas/cierres.test.mjs pruebas/liga.test.mjs
```
