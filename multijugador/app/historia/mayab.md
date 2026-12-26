# Mayab: la historia completa

> *«La tierra del faisán y del venado, donde el cielo se cayó una vez.»*

Este es el guion de Quetzal Online en la región de **Mayab**, desde que despiertas en Las Américas hasta el postjuego. Los personajes importantes llevan **placeholders** entre corchetes (`[LÍDER_1]`, `[RIVAL]`, `[CAMPEÓN]`...) para que les pongas nombre, cara y voz después. Los datos que el juego necesita (lugares, equipos con niveles, capítulos, eventos) están en [`mayab.json`](mayab.json), y una prueba (`pruebas/historia.test.mjs`) revisa que todo cuadre: que cada Pokémon exista en tu ROM, que cada gimnasio use su tipo, que los niveles suban y que cada lugar y personaje mencionado esté definido.

---

## 1. La región

Mayab es la península de Yucatán vuelta región Pokémon. Es plana, caliza y verde, y debajo está llena de agua: no hay ríos en la superficie, todos corren bajo tierra y salen a la luz en los **cenotes**. Los caminos entre ciudades se llaman **sacbés** (*caminos blancos*), como las calzadas de piedra que unían las ciudades mayas.

**Mérida, la Ciudad Blanca**, es el centro de todo. Su cuadrícula colonial se abre en barrios y la rodea el **Periférico**, de donde salen los sacbés a los cuatro rumbos:

| Barrio | Qué hay |
|---|---|
| **Las Américas** | Donde empiezas: tu casa y el Gran Museo del Mundo Maya, con el laboratorio de [PROFESOR/A]. |
| **Centro · Plaza Grande** | El corazón: Catedral, Palacio de Gobierno (oficina de la Liga), Casa de Montejo, el Centro Pokémon principal y la **Plaza de Comercio** donde se juntan los jugadores. |
| **Chenkú** | Gimnasio 1, tipo Planta: un invernadero de henequén y cactus. |
| **Paseo de Montejo** | Gimnasio 2, tipo Hada: una pasarela de moda en una casona porfiriana. |
| **Esperanza** | Gimnasio 3, tipo Lucha: la arena de lucha libre del barrio. |
| **Caucel** | Casas de jugadores y casas de gremio. |
| **Kanasín** | La cocina de Mayab: panuchos, salbutes y cochinita que dan ventajas temporales. |

Fuera de la ciudad:

- **Norte:** Sacbé 1 hasta **Dzibilchaltún**, sede de la Liga, con el Templo de las Siete Muñecas y el Cenote Xlacah. Luego el Sacbé 2 baja a la costa.
- **Costa:** **Puerto Progreso** (gimnasio 4, Agua) con el muelle más largo del país. Por la playa (Sacbé 3) se llega a Chicxulub Puerto, y tierra adentro (Sacbé 4) a **Chicxulub** (gimnasio 8, Dragón), el pueblo sobre el centro del cráter.
- **Poniente:** el Sacbé 5 cruza plantíos de henequén hasta la **Hacienda Yaxché**. El Sacbé 6 son pasarelas sobre el manglar hasta **Celestún** (gimnasio 5, Volador), la ría de los flamencos.
- **Oriente:** el Sacbé 7 lleva a **Izamal**, la Ciudad Amarilla (gimnasio 6, Eléctrico). El Sacbé 8 cruza selva baja hasta **Chichén Itzá**. Desde ahí, el Sacbé 12 (*Tierra del Impacto*) sube al norte por el borde del cráter.
- **Sur:** el Sacbé 9 lleva a **Cuzamá**, el pueblo de los truckitos (carritos de mula sobre rieles que bajan a los cenotes). El Sacbé 10, la Ruta Puuc, sube entre cerros y ruinas hasta **Uxmal** (gimnasio 7, Roca).
- **Bajo tierra:** el **Anillo de Cenotes**, una red de ríos subterráneos que sigue el borde del cráter y conecta casi toda la región. Es la ruta secreta de Xtabay. Cada cenote que limpies se vuelve un punto de viaje rápido.
- **Mar:** el **Arrecife Alacranes**, a medio día de Progreso (postjuego).

> **Dato real que sostiene la historia:** el Anillo de Cenotes existe, y los cenotes forman un semicírculo porque siguen el borde del cráter que dejó el meteorito de Chicxulub hace 66 millones de años. En Mayab, ese meteorito nunca terminó de apagarse.

---

## 2. El mito: Kukulkán del Cielo y la estrella caída

Los antiguos de Mayab contaban que una noche **la estrella cayó** y el mundo ardió. Del fuego salió la serpiente emplumada del cielo, **Kukulkán**, que se comió lo que quedaba de la estrella para que el fuego no volviera. Desde entonces vive en las nubes altas, y solo baja cuando la estrella se despierta.

Los arqueólogos del juego saben que Kukulkán del Cielo es **Rayquaza**. Pocos saben lo demás:

- Un pedazo de la estrella, el **Corazón de Chicxulub**, sigue latiendo en lo más hondo del cráter.
- Rayquaza megaevoluciona comiendo la energía de las estrellas caídas. Si el Corazón se despertara, Rayquaza bajaría a devorarlo y se volvería **Mega Rayquaza**.
- Un linaje de sacerdotes del sol, los **Ah Kin**, cuida el secreto desde hace siglos. Sus herederos son [CAMPEÓN] y su mentor/a, [LÍDER_8].
- Los equinoccios marcan cuándo la energía de la estrella sube por los cenotes: en primavera la sombra de la serpiente baja por El Castillo de Chichén Itzá, y en otoño el sol entra por la puerta del Templo de las Siete Muñecas.

La Estela del Adivino de Uxmal lo dice así:

> *«Cuando la sombra baje y la piedra del cielo despierte, la serpiente comerá la estrella y su cuerpo arderá. Quien sostenga la piedra sostendrá la serpiente.»*

La última línea es la que Xtabay leyó como una promesa.

---

## 3. Xtabay

### La leyenda

En los cuentos mayas, **Xkeban** era una mujer señalada por todos, pero de corazón bueno; **Utz-Colel** era admirada por virtuosa y tenía el corazón frío. Cuando murieron, de la tumba de Xkeban nació la flor de xtabentún, y de la de Utz-Colel un cactus espinoso. Celosa, Utz-Colel volvió como la **Xtabay**: un espíritu hermoso que espera junto a la ceiba y pierde a quien la sigue.

### La organización

**Xtabay** es una red criminal que atrapa, controla y contrabandea Pokémon por toda la península. Su tarjeta de visita es una **flor blanca** que dejan donde roban. Su emblema es esa flor sobre la silueta de una ceiba.

- **Fachada:** la **Fundación Sac-Nicté**, una beneficencia querida por todos. Restaura haciendas, dona piezas al museo y patrocina la Liga.
- **Negocio:** esconden Pokémon en pacas de henequén, los mueven por el Anillo de Cenotes en truckitos y los embarcan en Progreso en el barco **La Ceiba**.
- **Rangos:** Recluta → Capataz → Admin → **Utz-Colel**, que es como los admins llaman a quien manda.
- **Admins:**
  - [ADMIN_1], *el/la Hacendado/a*: dirige las haciendas fachada y el acopio de Pokémon.
  - [ADMIN_2], *el/la Capitán/a*: dirige La Ceiba y los embarques.
  - [ADMIN_3], *el/la Buzo/a*: conoce cada río del Anillo de Cenotes.
  - [ADMIN_4], *el/la Científico/a*: construye el **Resonador de Chicxulub**.
- **Jefe:** [JEFE_XTABAY], que todos conocen como **[MECENAS]**, el/la filántropo/a de la Fundación Sac-Nicté.

### El plan

1. **Fase Semilla:** financiar la investigación de [PROFESOR/A] sobre el meteorito con una donación de la Fundación, y robar el fragmento y los datos en cuanto la investigación esté lista.
2. **Fase Raíz:** usar el contrabando de Pokémon para pagar el Resonador y cavar hacia el cráter por el Anillo de Cenotes.
3. **Fase Flor:** en un equinoccio, despertar el Corazón de Chicxulub con el Resonador, atraer a Rayquaza, forzar su Megaevolución y capturarlo. Con Mega Rayquaza en sus manos, Xtabay ya no tendría que esconderse: gobernaría Mayab a la luz del día y se quedaría con el agua de los cenotes, que es la vida de toda la península.

---

## 4. Personajes

| Placeholder | Quién es |
|---|---|
| [PROTAGONISTA] | Tú. Vives en Las Américas y empiezas tu viaje el día que roban el museo. |
| [FAMILIA] | Quien te crió. Cocina para el barrio y conoce a todos. |
| [RIVAL] | Tu amistad de la infancia. Quiere ser fuerte a cualquier precio. Arco: orgullo → tentación → traición → redención. |
| [PROFESOR/A] | Investiga la Megaevolución y la energía del meteorito en el Gran Museo. |
| [CAMPEÓN] | Campeón/a de Mayab y heredero/a de los Ah Kin. Viaja de incógnito con sombrero de jipi. |
| [LÍDER_1] | Chenkú, Planta. Botánico/a y viverista; conoce cada hacienda henequenera. |
| [LÍDER_2] | Montejo, Hada. Diseñador/a de moda y anfitrión/a de la alta sociedad. |
| [LÍDER_3] | Esperanza, Lucha. Luchador/a enmascarado/a y entrenador/a del barrio. |
| [LÍDER_4] | Progreso, Agua. Pescador/a y capitán/a de la guardia costera. |
| [LÍDER_5] | Celestún, Volador. Guardabosques de la ría; protege a los flamencos. |
| [LÍDER_6] | Izamal, Eléctrico. Ingeniero/a de la central y radioaficionado/a. |
| [LÍDER_7] | Uxmal, Roca. Arqueólogo/a que lee las estelas. |
| [LÍDER_8] | Chicxulub, Dragón. El/la más veterano/a; guardián/a del cráter y mentor/a de [CAMPEÓN]. |
| [ALTO_MANDO_1] | Bicho. Vive en la selva y habla con los aluxes. |
| [ALTO_MANDO_2] | Fantasma. Guarda las tradiciones de Hanal Pixán. |
| [ALTO_MANDO_3] | Fuego. Sacerdote/isa del sol del equinoccio. |
| [ALTO_MANDO_4] | Psíquico. Astrónomo/a del Caracol; calcula los equinoccios. |
| [JEFE_XTABAY] / [MECENAS] | Preside la Fundación Sac-Nicté. En secreto es Utz-Colel, quien manda en Xtabay. |
| [ADMIN_1] a [ADMIN_4] | Los cuatro admins de Xtabay (ver arriba). |

**Pokémon iniciales:** Treecko (los geckos están en cada pared de Mérida), Fuecoco (los cocodrilos de la ría) y Quaxly (los patos de los cenotes). [RIVAL] elige el que le gana al tuyo.

---

## 5. La historia, capítulo por capítulo

### Prólogo · La Ciudad Blanca
*Las Américas, Gran Museo del Mundo Maya, Periférico.*

Amanece en Las Américas. En la tele de la cocina, [MECENAS] sonríe frente al Gran Museo:

> **[MECENAS]:** «La Fundación Sac-Nicté dona a Mérida un fragmento del meteorito de Chicxulub. Que la ciencia de Mayab sea la luz de Mayab.»

[FAMILIA] te manda al museo: [PROFESOR/A] te está esperando. En el laboratorio, entre vitrinas con glifos, eliges tu primer Pokémon. [RIVAL] llega corriendo, elige el que le gana al tuyo y te reta ahí mismo. Es tu primer combate.

[PROFESOR/A] te da la **Pokédex** y la **mochila** y te pide registrar los Pokémon del Periférico. En la hierba alta del anillo atrapas tu primer Pokémon. (Aquí se encienden los botones de **Pokédex** y **Mapa** del menú.)

Esa noche suenan las alarmas del museo. Cuando llegas, la vitrina del meteorito está rota y los servidores de [PROFESOR/A] están borrados. En el piso hay una **flor blanca**.

> **[PROFESOR/A]:** «Sabían exactamente qué llevarse. Mi investigación, el fragmento... ¿Quién sabía que ya había terminado?»

### Capítulo 1 · Raíces de henequén
*Circuito Colonias, Chenkú.*

Unos «voluntarios de la Fundación» con playeras blancas sacan Pokémon de la guardería de Chenkú «para llevarlos a un refugio». Los persigues entre viveros y quintas, y cuando los alcanzas, se les cae una flor blanca. Recuperas los Pokémon y los reclutas huyen hacia el poniente.

[LÍDER_1] te recibe en su invernadero. Después del combate te da la **Medalla Henequén** y una pista:

> **[LÍDER_1]:** «Esos camiones de henequén que pasan de noche... Las haciendas cerraron hace años. ¿Qué cargan, entonces?»

*Se abre la Plaza de Comercio: ya puedes intercambiar con otros jugadores.*

### Capítulo 2 · Noche de gala en Montejo
*Centro · Plaza Grande, Paseo de Montejo.*

En la Plaza Grande, [MECENAS] inaugura una fuente y la gente aplaude. Te saluda por tu nombre: «Tú eres quien recuperó los Pokémon de Chenkú. Mayab necesita gente como tú.» Al salir, [RIVAL] te reta frente a la Catedral; perdió contra [LÍDER_1] y no lo soporta.

Esa noche, la Fundación da una gala en una casona de Montejo. [LÍDER_2] sospecha de la lista de invitados y te cuela vestido/a de gala (*cambio de ropa de tu personaje*). En el sótano encuentras una **subasta de Pokémon robados**. Los reclutas te descubren, y un/a viajero/a con sombrero de jipi tumba las luces con un solo Pokémon y te saca por la cochera. Antes de irse, te dice:

> **Viajero/a:** «No le cuentes a nadie que me viste. Tampoco que viste esto. Todavía no te creerían.»

Es [CAMPEÓN], aunque aún no lo sabes. Vences a [LÍDER_2] en su pasarela de espejos y ganas la **Medalla Calesa**.

### Capítulo 3 · El barrio no se vende
*Esperanza, Kanasín.*

Una inmobiliaria de la Fundación quiere comprar el mercado de Esperanza. Los locatarios se niegan, y llegan los reclutas a sacarlos a la fuerza: bajo el mercado hay un cenote, y Xtabay quiere cavar hacia el Anillo.

**Defensa del mercado** (cooperativo, de 1 a 4 jugadores): oleadas de reclutas entre los puestos. Si juegas solo/a, te ayudan [LÍDER_3] y los vecinos. Al final aparece [ADMIN_1], *el/la Hacendado/a*, y aplasta a [RIVAL] frente a todos. Tú vences a [ADMIN_1] y el barrio celebra con cochinita traída de Kanasín.

[RIVAL] se va sin hablar. [LÍDER_3] te espera en la arena, enmascarado/a, para un combate de tres caídas. Ganas la **Medalla Barrio**.

> **[LÍDER_3]:** «El barrio no se vende. Ni el tuyo ni el mío. Cuando necesites manos, aquí hay muchas.»

*Se abren la lista de amigos y las casas de Caucel.*

### Capítulo 4 · El muelle más largo
*Sacbé 1, Dzibilchaltún, Sacbé 2, Puerto Progreso.*

Al norte, ves la puerta de la Liga en Dzibilchaltún, cerrada hasta que tengas ocho medallas. En Progreso, las pacas de henequén del puerto se mueven solas: dentro hay Pokémon. [LÍDER_4] y la guardia costera preparan un abordaje al barco **La Ceiba** y te suben a la lancha.

En la cubierta, entre contenedores, enfrentas a [ADMIN_2], *el/la Capitán/a*. Liberas la bodega, pero [ADMIN_2] salta al mar y se lo/la lleva un Sharpedo. Al final del muelle, vences a [LÍDER_4] entre las mareas y ganas la **Medalla Muelle**. Las pacas tenían una etiqueta: *Hacienda Yaxché*.

### Capítulo 5 · El oro verde
*Sacbé 5, Hacienda Yaxché.*

La Hacienda Yaxché, restaurada por la Fundación, es museo y fábrica de día. De noche, es el centro de acopio de Xtabay. [LÍDER_1] conoce cada pasillo de las haciendas y organiza el **asalto a la hacienda** (cooperativo): unos abren las bodegas mientras otros cuidan las salidas.

En la casa de máquinas te espera [RIVAL], con el uniforme blanco de Xtabay.

> **[RIVAL]:** «Me prometieron una piedra activadora. Con la Megaevolución nadie me vuelve a humillar. ¿Tú qué me ofreces? ¿Consejos?»

Vences a [RIVAL] y después a [ADMIN_1]. En la oficina de [ADMIN_1] encuentras los **planos del Resonador**, con una nota al margen: *«la piedra que llama a la serpiente del cielo»*. Liberas el almacén: cientos de Pokémon vuelven a sus hogares.

*Se abren los truckitos: viaje rápido entre los cenotes que limpies.*

### Capítulo 6 · Alas rosas
*Sacbé 6 (Manglar), Celestún.*

En el manglar, cazadores furtivos atrapan flamencos (Flamigo) con redes. [ADMIN_3], *el/la Buzo/a*, sale de un ojo de agua: los ríos subterráneos llegan hasta aquí. Lo/la vences y huye bajo el agua.

[LÍDER_5] te enfrenta en su torre sobre la ría, donde por primera vez ves un **movimiento Z**. Ganas la **Medalla Flamenco**. Después te lleva volando sobre el manglar: desde arriba se ven los caminos de los truckitos que entran y salen de la tierra en un semicírculo enorme. Es el Anillo de Cenotes, y Xtabay lo está usando entero.

### Capítulo 7 · La Ciudad Amarilla
*Sacbé 7, Izamal.*

Izamal está a oscuras: alguien se roba la electricidad de la central. [LÍDER_6] y tú siguen los cables hasta un pozo donde Xtabay carga baterías para el Resonador. Tras arreglar la central, [LÍDER_6] intercepta sus transmisiones de radio. Todas van firmadas igual: **«U.C.»**, y salen de las oficinas de la Fundación Sac-Nicté.

> **[LÍDER_6]:** «U.C... No conozco a ningún admin con esas iniciales. Pero conozco a alguien que firma todos los cheques de la Fundación.»

En la central pintada de amarillo, [LÍDER_6] **teracristaliza** a su as. Ganas la **Medalla Kinich**.

### Capítulo 8 · El descenso de Kukulkán
*Sacbé 8, Chichén Itzá. Evento del equinoccio de primavera, con todos los jugadores.*

Miles de personas esperan en la explanada de El Castillo a que la sombra de la serpiente baje por la escalera. [MECENAS] da un discurso desde la tarima de honor. Cuando la sombra toca la cabeza de piedra, los reclutas encienden un **prototipo del Resonador** alimentado con el fragmento robado del museo.

El cielo se abre y **Rayquaza baja**. Ruge sobre El Castillo y el prototipo estalla en pedazos. Rayquaza se va, pero todos lo vieron.

Entre el humo, [MECENAS] se quita la sonrisa como quien se quita una máscara:

> **[JEFE_XTABAY]:** «Un fragmento no basta. Necesitamos el Corazón. Y cuando lo tengamos, la serpiente vendrá a comer de mi mano. Sí, niño/a: Utz-Colel soy yo. Mayab me ha aplaudido por años. Me seguirá aplaudiendo.»

Combate contra [JEFE_XTABAY]. Al perder, salta al Cenote Sagrado y desaparece, como la Xtabay de la leyenda. [CAMPEÓN] se quita el sombrero de jipi y se presenta. [PROFESOR/A] entiende al fin quién financió su investigación, y para qué.

### Capítulo 9 · El Adivino
*Sacbé 9, Cuzamá, Anillo de Cenotes, Sacbé 10, Uxmal.*

En Cuzamá bajas en truckito a los cenotes y entras al **Anillo de Cenotes**: un calabozo de ríos, raíces de ceiba y túneles de Xtabay. Cada cenote que limpies se vuelve punto de viaje. En el último, [ADMIN_4], *el/la Científico/a*, calca la estela que trajeron de Uxmal. Lo/la vences, pero se lleva el calco.

En Uxmal, [LÍDER_7] te espera al pie de la Pirámide del Adivino, la que según la leyenda un enano construyó en una sola noche. Su as **dinamaxiza**. Ganas la **Medalla Adivino**. Juntos leen la estela: *«cuando la serpiente coma la estrella, su cuerpo arderá»*. [LÍDER_7] palidece: Xtabay va por el Corazón de Chicxulub.

### Capítulo 10 · Tierra del impacto
*Sacbé 12, Chicxulub, Cráter de Chicxulub.*

Por el borde del cráter, la tierra es roca fundida y los cenotes van en hilera. En las galerías bajo el pueblo, las perforadoras de Xtabay suenan día y noche. [LÍDER_8] te enfrenta en su observatorio de fósiles con un Garchomp que **megaevoluciona**. Ganas la **Medalla Impacto**, la octava.

Esa noche, frente a una fogata, [CAMPEÓN] y [LÍDER_8] te cuentan la historia de los Ah Kin, la estrella caída y el Corazón.

> **[CAMPEÓN]:** «Xtabay necesita un equinoccio para despertarlo. El de otoño es en unas semanas. Ve a la Liga: es el único lugar donde todos los líderes van a estar juntos. Si atacan, atacarán ahí.»

### Capítulo 11 · Camino de la Luz
*Camino de la Luz, Dzibilchaltún.*

El Camino de la Luz son galerías inundadas bajo el Cenote Xlacah. En la salida te espera [RIVAL], sin uniforme. Después de perder en la hacienda, Xtabay le quitó la piedra activadora y también a su Pokémon inicial, para «estudiarlo» en el cráter. [CAMPEÓN] lo encontró en las galerías mientras tú peleabas con [LÍDER_8], y [PROFESOR/A] se lo devolvió.

> **[RIVAL]:** «No te voy a pedir perdón con palabras. Te lo voy a pedir peleando con todo lo que tengo.»

Es el combate de su vida, y lo pierde sonriendo. Después vences, uno por uno, al **Alto Mando**: Bicho, Fantasma, Fuego y Psíquico.

### Capítulo 12 · Equinoccio
*Dzibilchaltún, el Anillo de Cenotes y las ocho ciudades de gimnasio.*

Combate final contra [CAMPEÓN] en el Templo de las Siete Muñecas, al amanecer del equinoccio de otoño. Al llegar a su último Pokémon, el sol entra por la puerta del templo y **todos los cenotes de Mayab se encienden a la vez**: Xtabay activa el Resonador de verdad, con un nodo bajo cada ciudad de gimnasio.

> **[CAMPEÓN]:** «Este combate no ha terminado. Lo terminamos después. Ahora, Mayab.»

**Operación Sacbé** (cooperativo, todos los jugadores): los ocho líderes defienden cada uno el cenote bajo su ciudad. Los jugadores eligen a qué nodo ir; si no hay suficientes, los líderes cubren los que falten. Por todo Mayab se ve a los aliados que fuiste juntando:

- [LÍDER_1] cierra las raíces de la Hacienda Yaxché.
- [LÍDER_2] evacúa Montejo.
- [LÍDER_3] y el barrio de Esperanza sostienen el túnel del mercado.
- [LÍDER_4] bloquea el puerto para que La Ceiba no zarpe.
- [LÍDER_5] guía desde el aire.
- [LÍDER_6] corta la energía del Resonador en Izamal.
- [LÍDER_7] sella la cámara de Uxmal.
- [LÍDER_8] sostiene el borde del cráter.

Cuando cae el octavo nodo, el escudo del cráter se rompe.

### Capítulo 13 · El corazón de Chicxulub
*Cráter de Chicxulub, Corazón de Chicxulub. Calabozo final.*

Bajas al núcleo con [CAMPEÓN] y [RIVAL]. **Combate doble** junto a [RIVAL] contra los admins. En la cámara más honda, el Corazón de Chicxulub late como una estrella dormida, y [JEFE_XTABAY] te espera junto al Resonador.

> **[JEFE_XTABAY]:** «¿Sabes qué es lo peor de ser Utz-Colel? Que todos te creen buena. Hoy dejo de fingir.»

**Combate final contra [JEFE_XTABAY].** Al perder, acciona el Resonador. El Corazón despierta, el techo de la caverna se abre al cielo y Rayquaza baja en espiral. El Resonador le fuerza la Megaevolución: **Mega Rayquaza**, enfurecida y fuera de control.

**Combate doble: tú y [CAMPEÓN] contra Mega Rayquaza.** No se puede atrapar: hay que calmarlo. Al vencer, Rayquaza vuelve a ver el Corazón y **lo devora por su propia voluntad**, como hace 66 millones de años. El Resonador se apaga, la caverna empieza a derrumbarse y [JEFE_XTABAY] queda atrapado/a entre los escombros hasta que llega la guardia costera de [LÍDER_4].

**Escape en truckito** por el Anillo de Cenotes mientras el agua sube.

### Epílogo · La flor blanca
*Dzibilchaltún, Chichén Itzá, Las Américas.*

Al amanecer siguiente, en el mismo templo, con los ocho líderes y medio Mayab de público, [CAMPEÓN] y tú terminan el combate. Al ganar, entras al **Salón de la Fama**.

Créditos: Rayquaza vuela sobre El Castillo, los flamencos se levantan en Celestún, Izamal vuelve a encenderse y [RIVAL] entrena en la arena de Esperanza. Escena final: en el jardín del Gran Museo, la ceiba que nunca daba flores está llena de **flores blancas**. Esta vez no son una amenaza.

---

## 6. Postjuego

- **El Cielo de Kukulkán:** en la cima de El Castillo, Rayquaza (nivel 70) espera a quien lo salvó. Si conoce Ascenso Draco, megaevoluciona.
- **Frente Alacranes:** instalación de combate en el arrecife, con torre, rondas dobles y buceo en barcos hundidos.
- **Hanal Pixán: el camino a Xibalbá:** del 31 de octubre al 2 de noviembre se abre el inframundo bajo el Cenote Sagrado. Al fondo espera Giratina (nivel 75).
- **Las cinco piedras del Puuc:** glifos en Kabah, Sayil, Labná, Uxmal y el Caracol despiertan a los Regi; juntos llaman a Regigigas.
- **Remanentes de Xtabay:** los admins escaparon. Cada semana uno aparece en un cenote distinto.
- **Revanchas:** líderes a nivel 75+ y Alto Mando a nivel 80+.
- **Los aluxes de la milpa:** deja ofrendas en las milpas; los aluxes (Impidimp, Morgrem, Grimmsnarl) te devuelven objetos raros, o te hacen travesuras.

---

## 7. El MMO dentro de la historia

- **Progreso por jugador:** cada cuenta guarda en qué capítulo va. Los eventos del mundo (equinoccios, Hanal Pixán, Mérida en Domingo) son compartidos por todos.
- **Momentos cooperativos:**
  - *Defensa del mercado* (capítulo 3): de 1 a 4 jugadores.
  - *Asalto a la hacienda* (capítulo 5): de 1 a 4 jugadores, con combates dobles.
  - *Operación Sacbé* (capítulo 12): de 1 a 8 jugadores, un nodo por ciudad.

  Si juegas solo/a, los personajes de la historia cubren a los jugadores que falten.
- **Lugares sociales:** Plaza de Comercio (Centro), casas de jugadores y gremios (Caucel), cocina (Kanasín) y Noche Mexicana (Montejo).
- **Menú de abajo a la derecha** (ya en el juego):
  - **Ajustes**, **Pokédex**, **Mapa**: se encienden en el prólogo.
  - **Comercio**: se enciende en el capítulo 1.
  - **Amigos**: se enciende en el capítulo 3.
- **Eventos del año:** Mérida en Domingo, Noche Mexicana, los dos equinoccios, Hanal Pixán, la temporada de nortes (Pokémon de hielo en la costa), la temporada de huracanes (Tornadus y Thundurus), el Carnaval de Mérida y las incursiones Dinamax y Teracristal en los cenotes.

---

## 8. Gimnasios, Liga y curva de niveles

Las cuatro mecánicas de Quetzal se enseñan una por gimnasio a partir del quinto: **movimiento Z** en Celestún, **Teracristalización** en Izamal, **Dinamax/Gigamax** en Uxmal y **Megaevolución** en Chicxulub.

| # | Ciudad | Líder | Tipo | Medalla | As (nivel) | Mecánica |
|---|---|---|---|---|---|---|
| 1 | Chenkú | [LÍDER_1] | Planta | Henequén | Maractus (13) | — |
| 2 | Montejo | [LÍDER_2] | Hada | Calesa | Togetic (21) | — |
| 3 | Esperanza | [LÍDER_3] | Lucha | Barrio | Hawlucha (27) | — |
| 4 | Progreso | [LÍDER_4] | Agua | Muelle | Sharpedo (33) | — |
| 5 | Celestún | [LÍDER_5] | Volador | Flamenco | Flamigo (39) | Z |
| 6 | Izamal | [LÍDER_6] | Eléctrico | Kinich | Luxray (45) | Tera |
| 7 | Uxmal | [LÍDER_7] | Roca | Adivino | Coalossal (51) | Gigamax |
| 8 | Chicxulub | [LÍDER_8] | Dragón | Impacto | Garchomp (57) | Mega |

**Liga Dzibilchaltún:**

- **Alto Mando:**
  - [ALTO_MANDO_1], Bicho: as Vikavolt (62).
  - [ALTO_MANDO_2], Fantasma: as Gengar (63).
  - [ALTO_MANDO_3], Fuego: as Typhlosion (64).
  - [ALTO_MANDO_4], Psíquico: as Metagross (65).
- **Campeón:** [CAMPEÓN], con Mega Aerodactyl (70), el Pokémon que «voló sobre el impacto».
- **Jefe final:** [JEFE_XTABAY], con Zoroark (71), el Pokémon de las ilusiones.
- **Mega Rayquaza:** nivel 70.

Los equipos completos, los combates clave con [RIVAL] y los admins, y los Pokémon salvajes de cada zona están en `mayab.json`.

---

## 9. Lo que falta para jugarlo

Esto es el guion completo y sus datos. Para que se juegue en el servidor faltan, en este orden:

1. **Los mapas de Mayab.** Los mapas de la ROM son los de Quetzal; Mayab necesita los suyos (se pueden armar con los tilesets de la ROM).
2. **Banderas de historia por cuenta** (capítulo y eventos vistos), guardadas como la Pokédex.
3. **Entrenadores con equipo fijo** (líderes, admins, [RIVAL]) usando los equipos de `mayab.json`: el motor de combate ya acepta sets con nivel, naturaleza, IV, EV y objeto.
4. **Diálogos de NPC** por capítulo y los **eventos cooperativos** (instancias de 1 a 8 jugadores).
5. **Nombres reales** para cada placeholder.
