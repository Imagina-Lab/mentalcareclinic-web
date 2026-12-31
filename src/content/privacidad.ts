import { chatActivoEnBuild } from "../config/chat";

/** Aviso de privacidad v0.4. Última actualización: 30 de diciembre de 2026. */

const chatActivo = chatActivoEnBuild();

const finalidadUno = chatActivo
  ? "Atender solicitudes de información, responder en el chat informativo de Inicio mediante el asistente virtual LuzMar y agendar las citas: la cita de Consulta Externa y, para las Estancias Residenciales, la cita de información sin costo, presencial o en línea."
  : "Atender solicitudes de información y agendar las citas: la cita de Consulta Externa y, para las Estancias Residenciales, la cita de información sin costo, presencial o en línea.";

const encargados = chatActivo
  ? "Los proveedores que tratan datos por nuestra cuenta, como el hospedaje del sitio, los servicios de correo y mensajería, OpenAI, proveedor del asistente virtual LuzMar del chat informativo de Inicio, en Estados Unidos (apartado 2.1), Plus Five Five, Inc. (Resend), proveedor de envío del boletín mensual, con operaciones principales de tratamiento en Estados Unidos (apartado 2.2), y la persona que lleva la contabilidad y la facturación, actúan como encargados y no como destinatarios de una transferencia. El sitio está alojado en Vercel."
  : "Los proveedores que tratan datos por nuestra cuenta, como el hospedaje del sitio, los servicios de correo y mensajería, Plus Five Five, Inc. (Resend), proveedor de envío del boletín mensual, con operaciones principales de tratamiento en Estados Unidos (apartado 2.2), y la persona que lleva la contabilidad y la facturación, actúan como encargados y no como destinatarios de una transferencia. El sitio está alojado en Vercel.";

const datosChat = chatActivo
  ? [
      "**Chat informativo de Inicio (asistente virtual LuzMar):** los mensajes que usted decida escribir durante la conversación. LuzMar no solicita nombre de pila ni ningún otro dato personal (apartado 2.1).",
    ]
  : [];

const datosBoletin =
  "**Boletín mensual de salud mental:** correo electrónico y datos de la suscripción: fecha y hora de la solicitud, de la confirmación y, en su caso, de la baja; versión del aviso y del texto de consentimiento aceptado; y estado de la suscripción. No pedimos nombre, datos de salud ni datos de pago para suscribirse.";

const finalidadesSecundarias =
  "**Finalidades que no son necesarias (puede negarse):** enviarle el boletín mensual de salud mental, que incluye publicidad institucional de los servicios de MentalCareClinic, así como información institucional, invitaciones a talleres, pláticas o actividades para familias, y pedirle su opinión sobre el servicio. El boletín solo se envía si usted lo solicita y confirma su suscripción. Puede cancelarlo en cualquier momento con el enlace de baja de cada edición o escribiendo a info@mentalcareclinic.com con el asunto «Baja del boletín». Si no desea los demás usos, escriba a info@mentalcareclinic.com con el asunto «No finalidades secundarias». Su negativa no afecta el servicio.";

const canalesDeContacto =
  "**Canales de contacto.** Este sitio no tiene formularios de registro de pacientes, contacto ni expediente clínico. Los únicos formularios del sitio son la suscripción voluntaria al boletín mensual en la sección «Publicaciones» (apartado 2.2) y el de donaciones en la sección «Donaciones» (apartado 2.3). Usted puede comunicarse con nosotros por WhatsApp, por teléfono o por correo. Si al pedir información o atención por esos canales usted comparte datos sobre su salud, son datos sensibles: le pedimos no enviar información clínica detallada por esos medios, y los trataremos solo para atender su solicitud y con su consentimiento expreso y por escrito cuando corresponda.";

const luzMarDonaciones = chatActivo
  ? "En la sección de donaciones, el asistente LuzMar únicamente explica el funcionamiento general del fondo y remite a los canales institucionales; no recibe datos financieros, solicitudes clínicas ni cartas."
  : "En la sección de donaciones no se reciben datos financieros, solicitudes clínicas ni cartas mediante un asistente conectado a un modelo externo.";

export const avisoPrivacidad = {
  title: "Aviso de privacidad | MentalCareClinic",
  description:
    "Aviso de privacidad de MentalCareClinic en Tuxtla Gutiérrez. Última actualización: 30 de diciembre de 2026.",
  h1: "Aviso de privacidad",
  actualizacion: "**Última actualización: 30 de diciembre de 2026**",
  whatsappMessage: "Hola. Quiero información sobre MentalCareClinic en Tuxtla Gutiérrez.",
  secciones: [
    {
      titulo: "1. Responsable y domicilio",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "**El amor lo-cura todo, A.C.**, asociación civil sin fines de lucro, que opera bajo los nombres comerciales «MentalCareClinic - Consulta Externa» y «MentalCareClinic - Estancia Residencial» (en adelante, «MentalCareClinic» o «el responsable»), con domicilio legal en Calzada al Sumidero núm. 2224, col. El Valle, C.P. 29010, Tuxtla Gutiérrez, Chiapas, México (RFC sujeto a validación documental; domicilio fiscal sujeto a validación documental), es responsable del tratamiento de sus datos personales conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares (LFPDPPP).",
        },
        {
          tipo: "p" as const,
          texto:
            "Consulta Externa y la Estancia Residencial son áreas de la A.C., independientes entre sí, con objetivos y administración propios. Asimismo, la asociación administra el programa **Fondo para el Cuidado Mental** (sección `/donaciones`), de forma separada del expediente clínico y de los cobros de cuotas por servicios contratados.",
        },
        {
          tipo: "p" as const,
          texto:
            "Le atendemos en Av. 15 Norte Oriente núm. 539, entre calles 4.ª y 5.ª Oriente Norte, col. La Pimienta, Tuxtla Gutiérrez, Chiapas, C.P. 29034: Consulta Externa en el interior A y Estancia Residencial en los interiores 2, 3, 4 y 5.",
        },
        {
          tipo: "p" as const,
          texto: "La persona encargada de los datos personales es el Director General de la A.C.",
        },
        {
          tipo: "p" as const,
          texto:
            "**Domicilio para ejercer sus derechos ARCO, revocar su consentimiento o limitar el uso de sus datos:** Av. 15 Norte Oriente núm. 539, interior A, col. La Pimienta, C.P. 29034, Tuxtla Gutiérrez, Chiapas.",
        },
        { tipo: "p" as const, texto: "**Correo:** info@mentalcareclinic.com." },
      ],
    },
    {
      titulo: "2. Datos personales que tratamos",
      bloques: [
        {
          tipo: "ul" as const,
          items: [
            "**Identificación y contacto:** nombre, edad o fecha de nacimiento, sexo, teléfono, WhatsApp, correo electrónico, domicilio e identificación oficial, solo para acreditar su identidad cuando haga falta.",
            "**Familiar, tutor, representante o red de apoyo:** nombre, parentesco, teléfono y correo de la persona que acompaña el proceso, y contacto de emergencia. Si usted nos da datos de otra persona, le pedimos que le informe y le entregue este aviso.",
            "**Datos de salud, que son datos personales sensibles:** motivo de consulta; antecedentes de salud física y mental; diagnósticos; evaluaciones psiquiátricas, psicológicas y médicas; tratamiento y medicamentos; información sobre consumo de sustancias; y seguimiento. También otros datos sensibles que usted comparta durante su atención, como vida familiar y afectiva, creencias u orientación sexual, que se tratan con las mismas garantías y solo para su atención.",
            "**Datos de facturación y pago:** nombre o razón social de quien paga, RFC, régimen fiscal, domicilio fiscal, uso de CFDI y correo para recibir facturas. El pago de servicios de atención se hace en efectivo o por transferencia bancaria a la cuenta de la A.C.",
            "**Datos de donaciones en línea (Fondo para el Cuidado Mental y PayPal):** nombre o nombre de cuenta que PayPal informe al confirmar la operación, correo electrónico del donante, destino elegido del fondo, monto en pesos mexicanos, moneda, folio interno, identificador de transacción, estado del pago, comisiones, importe neto y, en su caso, datos de aclaraciones, reembolsos o controversias (apartado 2.3). No solicitamos ni almacenamos números de tarjeta bancaria, códigos de seguridad (CVV) ni contraseñas de PayPal.",
            "**Datos de correspondencia voluntaria («Cartas del patio»):** únicamente si usted otorga su consentimiento expreso y por separado después de la aportación, el correo electrónico o medio de contacto que autorice para recibir el enlace privado de correspondencia y, en su caso, la respuesta breve que decida enviar. Por parte de la persona adulta apoyada que decida participar de forma voluntaria, únicamente la constancia de su consentimiento por separado, la nota o copia digital de su obra propia revisada sin identificadores y su decisión sobre crédito o anonimato (apartado 2.3).",
            "**Datos de navegación:** datos técnicos de la visita al sitio y, solo si usted lo acepta, datos de medición de visitas (apartado 11).",
            ...datosChat,
            datosBoletin,
            "**Imagen:** imágenes de las cámaras de videovigilancia instaladas en áreas comunes y exteriores de los establecimientos. No hay cámaras en dormitorios, baños ni consultorios.",
          ],
        },
        ...(chatActivo ? [] : [{ tipo: "p" as const, texto: canalesDeContacto }]),
      ],
    },
    ...(chatActivo
      ? [
          {
            titulo: "2.1 Chat informativo de Inicio",
            bloques: [
              {
                tipo: "p" as const,
                texto:
                  "La página de Inicio tiene un chat informativo automatizado atendido por el asistente virtual **LuzMar**. **LuzMar no solicita nombre de pila ni ningún otro dato personal**, y le pedimos no compartir datos médicos ni datos personales. Para responder, LuzMar usa un proveedor externo en Estados Unidos, **OpenAI**, que trata los datos por nuestra cuenta como encargado. Si usted escribe voluntariamente algún dato personal o de salud en el texto de su mensaje, ese contenido se procesa únicamente para responder su consulta mediante OpenAI.",
              },
              {
                tipo: "p" as const,
                texto:
                  "MentalCareClinic no guarda historiales de conversación en sus propios servidores, y el servicio está configurado sin almacenamiento de conversaciones: no guardamos historiales de conversación en nuestros servidores ni los usamos para entrenar modelos. OpenAI puede conservar registros temporales de los mensajes por seguridad o para prevenir abusos, conforme a su política de datos de la API, hasta por 30 días.",
              },
              {
                tipo: "p" as const,
                texto:
                  "LuzMar es solo un asistente informativo y no sustituye la atención médica ni psicológica. Le recomendamos expresamente no ingresar en el chat datos médicos, síntomas, diagnósticos ni datos personales, propios o de terceros. No use el chat en una emergencia: llame al 911 o a la Línea de la Vida, 800 911 2000.",
              },
              { tipo: "p" as const, texto: canalesDeContacto },
            ],
          },
        ]
      : []),
    {
      titulo: "2.2 Boletín mensual de salud mental",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "En la sección «Publicaciones» del sitio puede suscribirse al boletín mensual de salud mental de MentalCareClinic. El boletín reúne noticias e información de salud mental e incluye publicidad institucional de los servicios de MentalCareClinic. La suscripción es voluntaria. Para suscribirse solo pedimos su correo electrónico.",
        },
        {
          tipo: "p" as const,
          texto:
            "Usamos confirmación en dos pasos. Al solicitar la suscripción le enviamos un correo de confirmación, sin publicidad. La suscripción solo queda activa si usted confirma mediante el enlace de ese correo. Si no confirma, no le enviaremos el boletín.",
        },
        {
          tipo: "p" as const,
          texto:
            "Para enviar el boletín usamos a **Plus Five Five, Inc.**, que opera el servicio **Resend**, con operaciones principales de tratamiento en **Estados Unidos**. Resend trata su correo electrónico y los datos técnicos necesarios para entregar el mensaje, por nuestra cuenta y como encargado. El envío se configura **sin rastreo individual de aperturas ni de clics**. Puede consultar la política de privacidad de Resend en https://resend.com/legal/privacy-policy.",
        },
        {
          tipo: "p" as const,
          texto:
            "Puede cancelar su suscripción en cualquier momento, sin costo y sin contraseña, con el enlace «Cancelar suscripción» que aparece en cada edición, o escribiendo a info@mentalcareclinic.com con el asunto «Baja del boletín». La baja detiene los envíos siguientes del boletín. Cancelar el boletín no afecta su atención ni el uso de los demás servicios.",
        },
        {
          tipo: "p" as const,
          texto:
            "No usamos los datos de atención clínica, de citas ni de donaciones para suscribir a nadie al boletín, y no usamos la lista del boletín para fines de atención clínica.",
        },
      ],
    },
    {
      titulo: "2.3 Donaciones y PayPal (Fondo para el Cuidado Mental y Cartas del patio)",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "En la sección `/donaciones`, **El amor lo-cura todo, A.C.** pone a disposición el programa **Fondo para el Cuidado Mental** para recibir aportaciones voluntarias únicas en pesos mexicanos (MXN) destinadas a cuatro rubros: *Valoraciones*, *Tratamientos*, *Estancia residencial* y *Donde más se necesite*. En el entorno de prototipo privado solo se realizan pruebas técnicas en simulación local (y PayPal Sandbox cuando se configure) con datos ficticios, sin cargos reales ni recopilación de datos personales reales.",
        },
        {
          tipo: "ul" as const,
          items: [
            "**Procesamiento mediante PayPal México:** Cuando usted decide continuar con una aportación, el pago se procesa a través de **Operadora PayPal de México, S. de R.L. de C.V.** (con domicilio en Boulevard Manuel Ávila Camacho 137, piso 7, Polanco I Sección, Alcaldía Miguel Hidalgo, C.P. 11550, Ciudad de México, México) y el grupo corporativo **PayPal, Inc.**, quienes recaban y tratan directamente sus datos financieros y de pago como terceros responsables independientes conforme a sus propias políticas y pueden realizar transferencias internacionales de datos fuera de México. Antes de abrir PayPal, usted puede consultar el Aviso de Privacidad oficial de PayPal México en https://www.paypal.com/mx/legalhub/paypal/privacy-full.",
            "**Datos que regresa PayPal a la A.C.:** MentalCareClinic recibe de PayPal únicamente la confirmación de la operación (identificador de transacción, fecha, monto bruto, comisión, importe neto, moneda, estado del pago, referencia interna opaca del destino elegido y, según la configuración de la cuenta pagadora, el nombre y correo electrónico del donante) para conciliar el fondo, emitir el acuse institucional y atender aclaraciones o reembolsos.",
            "**Separación estricta de datos clínicos:** MentalCareClinic **nunca** envía a PayPal identidades de personas apoyadas, expedientes clínicos, diagnósticos, cartas, imágenes ni datos de salud en campos, referencias, URL ni metadatos. Tampoco reutiliza datos del pago para publicidad ni para enviar correspondencia no autorizada.",
            "**Aclaración sobre comprobantes fiscales:** «El amor lo-cura todo, A.C.» no es, por ahora, donataria autorizada por el SAT. Los donativos no son deducibles de impuestos y no emitimos CFDI de donativo. El comprobante de pago de PayPal y el acuse institucional no son comprobantes fiscales. Si en su momento la A.C. llegara a requerir datos fiscales adicionales o identificación reforzada por obligaciones legales o de prevención de operaciones con recursos de procedencia ilícita (LFPIORPI), se lo informaremos previamente.",
            "**Correspondencia voluntaria («Cartas del patio»):** Es un programa estrictamente opcional, posterior a la aportación y separado del flujo de pago. Solo se activa si el donante marca una casilla voluntaria (inicialmente desmarcada) después de confirmar la donación y, por separado, una persona adulta apoyada otorga su consentimiento expreso, informado y revocable para compartir una nota o copia digital de una obra propia, revisada por una persona designada para excluir cualquier dato de salud o dato identificable. No se promete anonimato absoluto frente a PayPal, a la A.C. ni a autoridades competentes, pero la identidad entre donante y persona apoyada permanece separada. Retirar el permiso detiene futuros envíos, aunque una copia ya recibida o guardada por quien la abrió no puede recuperarse con certeza.",
            `**LuzMar en \`/donaciones\`:** ${luzMarDonaciones}`,
          ],
        },
      ],
    },
    {
      titulo: "3. Finalidades",
      bloques: [
        { tipo: "p" as const, texto: "**Finalidades necesarias para el servicio (atención clínica y operación institucional):**" },
        {
          tipo: "ol" as const,
          items: [
            finalidadUno,
            "Realizar valoración, diagnóstico, tratamiento y seguimiento en Consulta Externa: psiquiatría, psicología clínica, psicoterapia psicoanalítica, pareja y familia.",
            "Valorar la pertinencia de un ingreso y prestar los servicios de la Estancia Residencial: la Valoración Global, la Estancia Breve para Estabilización (EREP), la Residencia de Puertas Abiertas (ERPA) y Medio Camino, en horarios fijos y sin pernocta. El ingreso a la EREP y a la ERPA es siempre voluntario.",
            "Integrar, conservar y resguardar el expediente clínico conforme a la NOM-004-SSA3-2012.",
            "Coordinar su atención con los profesionales externos que usted elija mantener y con su familia o red de apoyo, en los términos que usted autorice.",
            "Contactar a su familiar o contacto de emergencia en una situación de urgencia.",
            "Cotizar, cobrar, facturar y llevar la contabilidad.",
            "Atender solicitudes de derechos ARCO, revocación del consentimiento y limitación del uso.",
            "Cumplir obligaciones legales, sanitarias y fiscales, y atender requerimientos de autoridad competente.",
            "Mantener la seguridad de las personas y de las instalaciones mediante videovigilancia en áreas comunes y exteriores.",
          ],
        },
        { tipo: "p" as const, texto: "**Finalidades necesarias para el programa de Donaciones (Fondo para el Cuidado Mental):**" },
        {
          tipo: "ol" as const,
          items: [
            "Registrar, verificar, conciliar y asignar la aportación voluntaria al rubro elegido del Fondo para el Cuidado Mental, y generar el folio y acuse institucional correspondiente.",
            "Atender aclaraciones, errores de captura, cargos duplicados, solicitudes de reembolso y controversias relacionadas con una aportación.",
            "Elaborar informes trimestrales agregados y sin datos personales identificables sobre ingresos, apoyos aplicados y saldos del fondo.",
            "Cumplir obligaciones contables, fiscales y, cuando los montos alcancen los umbrales legales vigentes, de identificación y aviso previstas en la legislación de prevención de operaciones con recursos de procedencia ilícita (LFPIORPI).",
          ],
        },
        {
          tipo: "p" as const,
          texto:
            finalidadesSecundarias,
        },
        {
          tipo: "ul" as const,
          items: [
            "**Participar en «Cartas del patio»:** enviar al donante, de manera ocasional y solo si alguna persona adulta apoyada decide compartirlo voluntariamente, una nota breve o copia digital de una obra propia mediante enlace privado con caducidad, y moderar una única respuesta breve si ambas partes lo autorizaron por separado. Esta finalidad requiere su consentimiento expreso e independiente (casilla desmarcada por defecto) y puede revocarse en cualquier momento.",
          ],
        },
        {
          tipo: "p" as const,
          texto:
            "MentalCareClinic no usa testimonios, imágenes, voces ni casos de pacientes con fines publicitarios, y no segmenta comunicaciones por diagnóstico o tratamiento.",
        },
      ],
    },
    {
      titulo: "4. Consentimiento",
      bloques: [
        {
          tipo: "ul" as const,
          items: [
            "**Datos de salud (datos personales sensibles):** los tratamos solo con su consentimiento expreso y por escrito, otorgado con su firma autógrafa, firma electrónica o cualquier mecanismo de autenticación que se establezca, mediante el formato de consentimiento correspondiente que se le entrega por separado (art. 8 LFPDPPP). El consentimiento para la atención clínica nunca se extiende a «Cartas del patio» ni a otros fines.",
            "**Datos financieros o patrimoniales (incluidos los vinculados a pagos y donaciones):** requieren su consentimiento expreso, salvo las excepciones previstas en la ley cuando sean indispensables para cumplir obligaciones derivadas de la relación jurídica (arts. 7 y 9 LFPDPPP).",
            "**Participación en «Cartas del patio»:** requiere consentimientos separados, voluntarios, expresos y revocables tanto del donante (para recibir correspondencia) como de la persona adulta apoyada (uno para enviar una nota o copia digital de obra propia y otro independiente para admitir una respuesta). Nunca se deduce del pago, del apoyo económico ni de la lectura de este aviso.",
            "**Demás datos:** se entiende que consiente si, puesto a su disposición este aviso, no manifiesta su oposición.",
            "**Excepciones:** no se requiere consentimiento, entre otros casos, cuando una ley lo disponga, cuando exista una situación de emergencia que pueda dañarle, o cuando los datos sean indispensables para su atención médica mientras usted no esté en condiciones de otorgarlo, siempre que los trate una persona sujeta a secreto profesional.",
            "**Menores de edad y personas con representante:** el consentimiento lo otorga quien ejerza la patria potestad, la tutela o la representación legal. En el piloto de «Cartas del patio» no participan menores de edad.",
          ],
        },
      ],
    },
    {
      titulo: "5. Transferencias",
      bloques: [
        { tipo: "p" as const, texto: "Solo comunicamos sus datos a terceros cuando la ley lo permite sin su consentimiento (art. 36 LFPDPPP):" },
        {
          tipo: "ul" as const,
          items: [
            "a profesionales e instituciones de salud, incluidos servicios de urgencias y hospitales, para su prevención, diagnóstico, asistencia sanitaria o tratamiento, incluida una derivación o urgencia;",
            "a autoridades sanitarias, fiscales, administrativas, financieras o judiciales competentes, para cumplir una ley (incluidas obligaciones fiscales y de prevención de operaciones con recursos de procedencia ilícita cuando resulten aplicables) o un requerimiento fundado y motivado.",
          ],
        },
        {
          tipo: "p" as const,
          texto:
            "**Transferencia y tratamiento en donaciones con PayPal:** Cuando usted decide donar a través de PayPal, sus datos de operación se comunican a **Operadora PayPal de México, S. de R.L. de C.V.** y al grupo corporativo **PayPal, Inc.** (lo que implica transferencias internacionales conforme a las políticas de PayPal) con la finalidad exclusiva de procesar, validar, conciliar o, en su caso, reembolsar su aportación voluntaria. Esta comunicación resulta necesaria para ejecutar la operación que usted solicita y se rige además por el Aviso de Privacidad de PayPal México (https://www.paypal.com/mx/legalhub/paypal/privacy-full).",
        },
        {
          tipo: "p" as const,
          texto:
            "Cualquier otra comunicación de sus datos a un tercero, por ejemplo a un familiar que usted designe, requiere su consentimiento, salvo en una urgencia.",
        },
        {
          tipo: "p" as const,
          texto: encargados,
        },
      ],
    },
    {
      titulo: "6. Seguridad y confidencialidad",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "MentalCareClinic mantiene medidas administrativas, técnicas y físicas para proteger sus datos, incluida la separación de accesos entre administración financiera del fondo, asignación de apoyos, expediente clínico y moderación de «Cartas del patio». El personal y los encargados guardan confidencialidad, además del secreto profesional de los profesionales de la salud. Si ocurre una vulneración de seguridad que afecte de forma significativa sus derechos, se lo informaremos.",
        },
        {
          tipo: "p" as const,
          texto: "Le recomendamos no enviar información clínica ni datos bancarios por redes sociales ni comentarios públicos.",
        },
      ],
    },
    {
      titulo: "7. Conservación",
      bloques: [
        {
          tipo: "ul" as const,
          items: [
            "Expediente clínico: al menos cinco años desde la fecha del último acto médico (NOM-004-SSA3-2012).",
            "Datos fiscales, contables y registros de conciliación de donativos: durante el plazo que exijan las leyes fiscales y, en su caso, la normativa aplicable de prevención de operaciones con recursos de procedencia ilícita, conforme al plazo que confirme contabilidad y asesoría legal.",
            "Permisos y retiros de «Cartas del patio»: mientras permanezca vigente la autorización y, tras su revocación, únicamente el registro mínimo necesario para acreditar el consentimiento otorgado y respetar la baja, conforme al plazo que confirme contabilidad y asesoría legal.",
            "Solicitudes de información que no deriven en atención: tres meses.",
            "Datos de suscripción al boletín: mientras la suscripción esté activa. Si usted no confirma la solicitud, la eliminamos cuando vence el enlace de confirmación.",
            "Registro de bajas del boletín: conservamos solo el dato mínimo necesario para no volver a enviarle el boletín y para acreditar la baja, durante el tiempo necesario para ese fin.",
          ],
        },
      ],
    },
    {
      titulo: "8. Derechos ARCO",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "Usted o su representante legal puede acceder a sus datos, rectificarlos si son inexactos o incompletos, cancelarlos y oponerse a su tratamiento.",
        },
        {
          tipo: "p" as const,
          texto:
            "**Canales de atención**, con el mismo correo y el mismo domicilio:",
        },
        {
          tipo: "ul" as const,
          items: [
            "**Consulta Externa:** escriba a info@mentalcareclinic.com con el asunto «Solicitud ARCO - Consulta Externa», o entregue su solicitud por escrito en Av. 15 Norte Oriente núm. 539, interior A, col. La Pimienta, C.P. 29034, Tuxtla Gutiérrez, Chiapas, indicando «Consulta Externa».",
            "**Estancia Residencial:** escriba a info@mentalcareclinic.com con el asunto «Solicitud ARCO - Estancia Residencial», o entregue su solicitud por escrito en la misma dirección, indicando «Estancia Residencial».",
            "**Boletín:** escriba a info@mentalcareclinic.com con el asunto «Solicitud ARCO - Boletín», o entregue su solicitud por escrito en Av. 15 Norte Oriente núm. 539, interior A, col. La Pimienta, C.P. 29034, Tuxtla Gutiérrez, Chiapas, indicando «Boletín».",
            "**Donaciones y Cartas del patio:** escriba a info@mentalcareclinic.com con el asunto «Solicitud ARCO - Donaciones», o entregue su solicitud por escrito en la misma dirección, indicando «Donaciones».",
          ],
        },
        {
          tipo: "p" as const,
          texto: "Horario de recepción: lunes a viernes, de 10:00 a 14:00. Si no indica el área, su solicitud se atiende igual.",
        },
        {
          tipo: "p" as const,
          texto:
            "La solicitud debe incluir su nombre y un medio para recibir notificaciones; los documentos que acrediten su identidad o la de su representante; la descripción de los datos sobre los que ejerce el derecho; el derecho que desea ejercer; y cualquier otro elemento que facilite localizar sus datos. En rectificación, indique el cambio y aporte el documento que lo sustente.",
        },
        {
          tipo: "p" as const,
          texto:
            "**Plazos:** le comunicaremos la respuesta en un máximo de 20 días hábiles desde que recibimos la solicitud; si procede, se hará efectiva dentro de los 15 días hábiles siguientes. Ambos plazos pueden ampliarse una sola vez por un periodo igual cuando se justifique.",
        },
        {
          tipo: "p" as const,
          texto:
            "**Costo:** el ejercicio de estos derechos es gratuito; solo podrán cobrarse costos de reproducción, copias o envío.",
        },
        {
          tipo: "p" as const,
          texto:
            "La cancelación puede no proceder cuando la ley obliga a conservar los datos, por ejemplo el expediente clínico o la documentación contable y fiscal durante su plazo legal de conservación. Una negativa siempre se le comunica con su motivo.",
        },
      ],
    },
    {
      titulo: "9. Revocación del consentimiento",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "Puede revocar su consentimiento en cualquier momento, sin efectos retroactivos, por los mismos medios del apartado 8, con el asunto «Revocación» (o «Revocación - Cartas del patio» para correspondencia voluntaria). Si revoca el consentimiento para datos de salud necesarios para su atención, es posible que no podamos continuar prestándole el servicio; se lo explicaremos. Si revoca su permiso para «Cartas del patio», se detendrán de inmediato futuros envíos sin afectar su aportación ni el apoyo otorgado; no obstante, una copia digital que ya hubiera sido vista o descargada no puede recuperarse con certeza. La revocación no alcanza los datos que debamos conservar por obligación legal.",
        },
        {
          tipo: "p" as const,
          texto:
            "Si desea dejar de recibir el boletín mensual, use el enlace «Cancelar suscripción» de cualquier edición o escriba a info@mentalcareclinic.com con el asunto «Baja del boletín». La baja no afecta su atención.",
        },
      ],
    },
    {
      titulo: "10. Limitar el uso o la divulgación",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "Para dejar de recibir información institucional, invitaciones o correspondencia de «Cartas del patio», escriba a info@mentalcareclinic.com con el asunto «Limitar uso» (o use el botón «Retirar mi permiso» cuando esté habilitado en la interfaz). También puede rechazar la medición de visitas (apartado 11).",
        },
        {
          tipo: "p" as const,
          texto:
            "Para dejar de recibir el boletín mensual, use el enlace «Cancelar suscripción» de cualquier edición o escriba a info@mentalcareclinic.com con el asunto «Baja del boletín».",
        },
      ],
    },
    {
      titulo: "11. Cookies y tecnologías similares",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "Este sitio no usa cookies ni píxeles publicitarios, ni herramientas para inferir o segmentar por condiciones de salud.",
        },
        {
          tipo: "ul" as const,
          items: [
            "**Medición de visitas:** el sitio puede usar Google Analytics para contar las páginas visitadas y los clics en WhatsApp o en el teléfono. Solo se carga si usted pulsa «Aceptar» en el aviso «Medición de visitas». Si acepta, Google Analytics puede guardar cookies en su navegador. Si pulsa «Rechazar», la medición no se carga y esas cookies se borran. Su decisión se guarda en su navegador, y puede cambiarla con «Cambiar la decisión de cookies», en el pie de página. Si la medición no está activa, el sitio no muestra ese aviso ni carga Google Analytics. En el prototipo privado de `/donaciones`, la medición y los píxeles permanecen desactivados.",
            "**Mapa:** el mapa del sitio, en Inicio, es de Google y solo se carga cuando usted pulsa «Mostrar mapa».",
            "**Boletín por correo:** el envío del boletín se configura sin rastreo individual de aperturas ni de clics.",
            "**Servicios de PayPal en `/donaciones`:** al interactuar con el botón o la ventana de PayPal para completar una aportación, PayPal puede establecer sus propias cookies técnicas o de prevención de fraude conforme a su Aviso de Privacidad (https://www.paypal.com/mx/legalhub/paypal/privacy-full). Estos servicios no se cargan para perfilar ni segmentar por condiciones de salud.",
            "**Cookie técnica del prototipo:** en la demostración local de `/donaciones` se usa la cookie técnica HttpOnly `mcc_donaciones_demo`, exclusiva de esa demo, para conservar el estado ficticio de la prueba. No se usa para rastreo, publicidad ni medición de visitas.",
            "**Registro de su donativo.** Para confirmar y conciliar cada donativo, guardamos en una base de datos en la nube un registro mínimo: una referencia interna, el monto, el destino que usted eligió, el estado del pago y los números de orden y de pago que asigna PayPal. No guardamos su nombre, su correo, su dirección IP ni datos de su tarjeta, y nunca datos de salud. Neon presta el servicio de esa base de datos desde servidores ubicados en Estados Unidos, como encargado que trata los datos solo por nuestra cuenta y siguiendo nuestras instrucciones. Conservamos este registro solo el tiempo necesario para cumplir las finalidades de este aviso y nuestras obligaciones legales; después lo eliminamos.",
          ],
        },
        {
          tipo: "p" as const,
          texto: "También puede borrar o bloquear las cookies desde la configuración de su navegador.",
        },
      ],
    },
    {
      titulo: "12. Cambios a este aviso",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "Publicaremos cualquier cambio en www.mentalcareclinic.com/avisodeprivacidad, con su nueva fecha de actualización, y lo tendremos disponible en recepción. Si el cambio implica una finalidad nueva, le pediremos de nuevo su consentimiento antes de aplicarla.",
        },
      ],
    },
    {
      titulo: "13. Autoridad",
      bloques: [
        {
          tipo: "p" as const,
          texto:
            "La autoridad que vigila el cumplimiento de la LFPDPPP es la Secretaría Anticorrupción y Buen Gobierno. Si considera que su solicitud no fue atendida, puede acudir a esa Secretaría dentro de los 15 días hábiles siguientes a que le comuniquemos la respuesta, o a partir de que venza el plazo de respuesta si no la recibe. Información: https://protecciondatospersonales.buengobierno.gob.mx/sector-privado.html",
        },
      ],
    },
  ],
} as const;

export function htmlDelAviso(texto: string): string {
  let html = texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replaceAll(
    "info@mentalcareclinic.com",
    '<a href="mailto:info@mentalcareclinic.com">info@mentalcareclinic.com</a>',
  );
  html = html.replaceAll(
    "https://protecciondatospersonales.buengobierno.gob.mx/sector-privado.html",
    '<a href="https://protecciondatospersonales.buengobierno.gob.mx/sector-privado.html">https://protecciondatospersonales.buengobierno.gob.mx/sector-privado.html</a>',
  );
  html = html.replaceAll(
    "https://resend.com/legal/privacy-policy",
    '<a href="https://resend.com/legal/privacy-policy">https://resend.com/legal/privacy-policy</a>',
  );
  html = html.replaceAll(
    "https://www.paypal.com/mx/legalhub/paypal/privacy-full",
    '<a href="https://www.paypal.com/mx/legalhub/paypal/privacy-full">https://www.paypal.com/mx/legalhub/paypal/privacy-full</a>',
  );
  html = html.replaceAll(
    "www.mentalcareclinic.com/avisodeprivacidad",
    '<a href="/avisodeprivacidad">www.mentalcareclinic.com/avisodeprivacidad</a>',
  );
  return html;
}
