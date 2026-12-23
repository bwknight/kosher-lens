// Translate UI copy only. Keep canonical values in the scanner, catalog and reports.
(() => {
  const picker = document.getElementById("language");
  const key = "kl-language";
  const messages = new Map();
  const rows = `
Language|שפה|Idioma
Shopping list|סל קניות|Lista de compras
Retail listing only. Check the printed kosher seal, fat percentage and size on this package.|הזיהוי לפי קטלוג מסחרי. בדקו את חותמת הכשרות, אחוז השומן והמשקל שעל האריזה.|Referencia comercial. Comprueba el sello kosher, el porcentaje de grasa y el peso del envase.
Tara reports Badatz supervision|לפי טרה, המוצר כשר בהשגחת הבד״ץ|Tara indica supervisión de Badatz
Check the exact product and the Badatz seal on your package. No barcode match is available for this listing.|בדקו שהמוצר זהה ושסמל הבד״ץ מופיע על האריזה. ברשומה הזו אין ברקוד להשוואה.|Verifica el producto exacto y el sello Badatz en el envase. Esta ficha no incluye un código de barras.
I verified the package and seal|בדקתי שהמוצר וההכשר תואמים|Verifiqué el envase y el sello
Product identified|המוצר זוהה|Producto identificado
Kosher status unverified|הכשרות טרם אומתה|Estado kosher sin verificar
KosherLens • Product checker|KosherLens • בדיקת מוצרים|KosherLens • Verificador de productos
History|היסטוריה|Historial
How it works|איך זה עובד|Cómo funciona
Country of purchase|מדינת הרכישה|País de compra
Choose a country|בחירת מדינה|Elige un país
Choose a country above to search|לחיפוש יש לבחור מדינה למעלה|Elige un país arriba para buscar
Is it|זה|¿Es
kosher?|כשר?|kosher?
Scan barcode|סריקת ברקוד|Escanear código
Take photo|צילום מוצר|Tomar foto
Shelf mode|סריקת מדף|Modo estante
Enter barcode manually|הקלדת ברקוד|Introducir código a mano
Symbol guide|מדריך סמלי כשרות|Guía de símbolos
Product name or brand|שם המוצר או המותג|Nombre del producto o marca
Search products|חיפוש מוצרים|Buscar productos
Search|חיפוש|Buscar
Scans and selected products are sent to the admin dashboard.|סריקות ומוצרים שנבחרו נשלחים ללוח הניהול.|Los escaneos y los productos seleccionados se envían al panel de administración.
Details|פרטים|Detalles
My kosher preferences|העדפות הכשרות שלי|Mis preferencias kosher
Dashboard sync|סנכרון עם לוח הניהול|Sincronización con el panel
Photos stay on your device unless you choose AI or reporting.|התמונות נשארות במכשיר אלא אם בחרתם בבדיקת AI או בדיווח.|Las fotos se quedan en tu dispositivo salvo si eliges IA o enviar un informe.
Report incorrect recognition|דיווח על זיהוי שגוי|Informar de un error de reconocimiento
Choose a product photo|בחירת תמונת מוצר|Elegir foto del producto
Choose a product-only photo you have permission to share. Exclude people and personal details.|בחרו תמונה של המוצר בלבד שיש לכם רשות לשתף. אל תכללו אנשים או פרטים אישיים.|Elige una foto del producto que tengas permiso para compartir. Excluye personas y datos personales.
I agree to send this photo and country to the administrator for private scanner tests. Pending photos expire in 14 days, approved examples in 90 days. No training or public sharing.|אני מסכים או מסכימה לשלוח את התמונה והמדינה למנהל לבדיקות פרטיות של הסורק. תמונות ממתינות יימחקו אחרי 14 יום ודוגמאות מאושרות אחרי 90 יום. אין אימון או שיתוף פומבי.|Acepto enviar esta foto y el país al administrador para pruebas privadas. Las fotos pendientes caducan en 14 días y las aprobadas en 90 días. Sin entrenamiento ni difusión pública.
Send test photo|שליחת תמונה לבדיקה|Enviar foto de prueba
Photo received for review.|התמונה התקבלה לבדיקה.|Foto recibida para revisión.
Choose another photo.|בחרו תמונה אחרת.|Elige otra foto.
Review required|נדרשת בדיקה|Requiere revisión
Sources disagree or package conditions apply|יש סתירה בין המקורות או תנאים על האריזה|Las fuentes discrepan o hay condiciones del envase
Sources & privacy|מקורות ופרטיות|Fuentes y privacidad
Update offline catalog|עדכון הקטלוג במכשיר|Actualizar catálogo sin conexión
Close|סגירה|Cerrar
Albania|אלבניה|Albania
Argentina|ארגנטינה|Argentina
Austria|אוסטריה|Austria
Canada|קנדה|Canadá
Colombia|קולומביה|Colombia
France|צרפת|Francia
India|הודו|India
Israel|ישראל|Israel
Italy|איטליה|Italia
Malta|מלטה|Malta
Netherlands|הולנד|Países Bajos
Switzerland|שווייץ|Suiza
United Kingdom|בריטניה|Reino Unido
United States|ארצות הברית|Estados Unidos
Chief Rabbinate of Israel|הרבנות הראשית לישראל|Gran Rabinato de Israel
OU-marked packages only|רק לאריזות עם סמל OU|Solo envases con símbolo OU
No verified local list|אין רשימה מקומית מאומתת|Sin lista local verificada
Guided product search|חיפוש מוצרים מודרך|Búsqueda guiada de productos
OK symbol|סמל OK|Símbolo OK
Guided photo and symbol check|בדיקה מודרכת של תמונה וסמל|Verificación guiada de foto y símbolo
Live directory|מאגר מקוון|Directorio en línea
Guided check|בדיקה מודרכת|Verificación guiada
Import register, manufacturers and local directories|מאגר היבוא, יצרנים ומאגרים מקומיים|Registro de importaciones, fabricantes y directorios locales
Barcode lookup|חיפוש לפי ברקוד|Búsqueda por código de barras
Name suggestions|הצעות לפי שם|Sugerencias por nombre
Current guide|מדריך עדכני|Guía actual
Manual check|בדיקה ידנית|Verificación manual
Product list|רשימת מוצרים|Lista de productos
Guided directory check|בדיקה מודרכת במאגר|Consulta guiada del directorio
Guided PDF check|בדיקה מודרכת בקובץ PDF|Consulta guiada del PDF
Enter barcode|הקלדת ברקוד|Introducir código de barras
Number below the barcode|המספר שמתחת לברקוד|Número debajo del código de barras
8, 12, 13 or 14 digits|8, 12, 13 או 14 ספרות|8, 12, 13 o 14 dígitos
Check product|בדיקת המוצר|Verificar producto
Invalid barcode. Check every digit, including the last one.|ברקוד לא תקין. בדקו את כל הספרות כולל האחרונה.|Código no válido. Revisa cada dígito, incluido el último.
Try an Italian barcode|ניסיון עם ברקוד איטלקי|Probar un código italiano
Enter at least two letters or numbers.|יש להקליד לפחות שתי אותיות או ספרות.|Escribe al menos dos letras o números.
Your recent checks in this country will appear here.|כאן יופיעו הבדיקות האחרונות במדינה זו.|Aquí aparecerán tus consultas recientes en este país.
Clear history and saved examples|מחיקת היסטוריה ודוגמאות שמורות|Borrar historial y ejemplos guardados
Export saved examples|ייצוא דוגמאות שמורות|Exportar ejemplos guardados
Report incorrect result|דיווח על תוצאה שגויה|Informar de un resultado incorrecto
Take a photo|צילום מוצר|Tomar una foto
Photograph the front of the package. Include the brand, flavor and size, or take a close-up of the barcode.|צלמו את חזית האריזה עם המותג, הטעם והגודל, או צלמו את הברקוד מקרוב.|Fotografía el frente del envase con la marca, el sabor y el tamaño, o toma una foto del código de barras de cerca.
Compare packaging and detect symbols (one advanced scan on success)|השוואת אריזות וזיהוי סמלים (סריקה מתקדמת אחת בהצלחה)|Comparar envases y detectar símbolos (un escaneo avanzado si tiene éxito)
Open camera|פתיחת מצלמה|Abrir cámara
Choose photo|בחירת תמונה|Elegir foto
Try sample images|ניסיון עם תמונות לדוגמה|Probar imágenes de ejemplo
Read a barcode image|קריאת תמונת ברקוד|Leer imagen de código de barras
Read a label image|קריאת תמונת תווית|Leer imagen de etiqueta
Compare a vanilla variant|השוואה לגרסת וניל|Comparar variante de vainilla
Flash|פלאש|Flash
Align barcode in frame|מקמו את הברקוד במסגרת|Alinea el código en el recuadro
Barcode|ברקוד|Código de barras
Photo|תמונה|Foto
Shelf|מדף|Estante
Keep both ends visible with space around them.|השאירו מרווח משני קצות הברקוד.|Deja espacio a ambos lados del código y mantén los extremos visibles.
Camera unavailable|המצלמה אינה זמינה|Cámara no disponible
Camera paused|המצלמה מושהית|Cámara en pausa
Choose photo instead|בחירת תמונה במקום צילום|Elegir una foto en su lugar
Enter manually|הקלדה ידנית|Introducir a mano
Focus on the name|מיקוד בשם המוצר|Enfoca el nombre
Drag a box around the brand, product name, flavor and size.|סמנו מלבן סביב המותג, שם המוצר, הטעם והגודל.|Traza un recuadro alrededor de la marca, el nombre, el sabor y el tamaño.
Read selection|קריאת האזור המסומן|Leer selección
Rotate photo|סיבוב תמונה|Girar foto
Use another photo|בחירת תמונה אחרת|Usar otra foto
Reading photo…|קורא תמונה…|Leyendo foto…
Looking for a barcode…|מחפש ברקוד…|Buscando código…
Checking barcode…|בודק ברקוד…|Verificando código…
Scan a shelf|סריקת מדף|Escanear un estante
Live shelf view|סריקת מדף בזמן אמת|Escaneo en vivo
Take a shelf photo|צילום מדף|Fotografiar estante
Choose shelf photo|בחירת תמונת מדף|Elegir foto del estante
Test camera speed|בדיקת מהירות המצלמה|Probar velocidad de cámara
My package photos & barcodes|תמונות האריזות והברקודים שלי|Mis fotos de envases y códigos
One advanced scan per successful shelf photo or live session of up to five minutes. Samples are free.|כל תמונת מדף מוצלחת או סריקה חיה של עד חמש דקות נספרת כסריקה מתקדמת אחת. הדוגמאות בחינם.|Se cuenta un escaneo avanzado por foto de estante procesada con éxito o sesión en vivo de hasta cinco minutos. Los ejemplos son gratuitos.
Green requires an eligible exact listing or your confirmation.|ירוק מצריך התאמה מדויקת לרישום מתאים או אישור שלכם.|El verde requiere una coincidencia exacta válida o tu confirmación.
Package names are suggestions. Verify against the selected source.|שמות המוצרים הם הצעות. יש לבדוק אותם במקור הנבחר.|Los nombres son sugerencias. Compruébalos en la fuente seleccionada.
Frame a few products straight on. Leave space between packages and keep price tags out of view.|צלמו כמה מוצרים מלפנים. השאירו רווח בין האריזות והימנעו מצילום תגי מחיר.|Encuadra varios productos de frente. Deja espacio entre envases y evita las etiquetas de precio.
The first package scan downloads a 33 MB detector. Camera frames are processed on this device.|בסריקה הראשונה יורד מודל זיהוי בנפח 33 מ״ב. התמונות מעובדות במכשיר.|El primer escaneo descarga un detector de 33 MB. Las imágenes se procesan en este dispositivo.
Detector credits and source|מקור המודל וקרדיטים|Créditos y fuente del detector
Reading shelf…|קורא מדף…|Leyendo estante…
Preparing photo on this device…|מכין את התמונה במכשיר…|Preparando foto en este dispositivo…
Photo unavailable|התמונה אינה זמינה|Foto no disponible
Try another photo|ניסיון עם תמונה אחרת|Probar otra foto
Session ended|הסריקה הסתיימה|Sesión finalizada
Start another session|התחלת סריקה חדשה|Iniciar otra sesión
Shelf results|תוצאות סריקת המדף|Resultados del estante
New shelf|מדף חדש|Nuevo estante
← Back to shelf|→ חזרה למדף|← Volver al estante
Live view|תצוגה חיה|Vista en vivo
Apply grid|החלת רשת|Aplicar cuadrícula
Auto|אוטומטי|Automático
Rotate 90°|סיבוב ב־90°|Girar 90°
Which package is this?|איזו אריזה זו?|¿Qué envase es?
Barcode incomplete or unclear|הברקוד חלקי או מטושטש|Código incompleto o borroso
Allow camera access in your browser or choose a photo of the barcode.|אפשרו גישה למצלמה בדפדפן או בחרו תמונת ברקוד.|Permite el acceso a la cámara en el navegador o elige una foto del código.
Use photo|שימוש בתמונה|Usar foto
Kosher symbol guide|מדריך סמלי כשרות|Guía de símbolos kosher
Look for the full certifier’s mark near the ingredients. These text descriptions help identify common marks.|חפשו את הסמל המלא של גוף הכשרות ליד רשימת הרכיבים. התיאורים מסייעים בזיהוי סמלים נפוצים.|Busca el sello completo del certificador junto a los ingredientes. Estas descripciones ayudan a identificar símbolos comunes.
A U inside a circle. A plain OU usually means pareve.|האות U בתוך עיגול. OU ללא תוספת מציין בדרך כלל פרווה.|Una U en un círculo. OU solo suele indicar parve.
OU with a D can also indicate dairy equipment.|סמל OU עם D עשוי לציין גם ציוד חלבי.|OU con D también puede indicar equipo lácteo.
P beside the OU means Passover, not pareve.|האות P ליד OU מציינת כשרות לפסח ולא פרווה.|La P junto a OU significa Pésaj, no parve.
Look for the supervising agency. חלבי means dairy, בשרי meat and פרווה pareve.|חפשו את גוף הכשרות ואת הסימון חלבי, בשרי או פרווה.|Busca el organismo supervisor. חלבי significa lácteo, בשרי cárnico y פרווה parve.
A plain K is ambiguous. Check the exact item in the|האות K לבדה אינה חד־משמעית. בדקו את המוצר המדויק אצל|Una K sola es ambigua. Verifica el artículo exacto con
local certifier|גוף הכשרות המקומי|el certificador local
Check a label|בדיקת תווית|Verificar etiqueta
Kosher|כשר|Kosher
Dairy|חלבי|Lácteo
Pareve|פרווה|Parve
Meat|בשרי|Cárnico
Passover|פסח|Pésaj
Not kosher|לא כשר|No kosher
Non-kosher|לא כשר|No kosher
Unverified|לא אומת|Sin verificar
Kosher listing|מופיע ברשימת הכשרות|En la lista kosher
Kosher factory listing|המפעל מופיע ברשימת הכשרות|Fábrica en la lista kosher
Check the original package|בדקו את האריזה המקורית|Revisa el envase original
Package not verified.|האריזה לא אומתה.|Envase sin verificar.
Check the original package for the required mark, manufacturer, origin and all conditions below.|בדקו באריזה המקורית את הסמל הנדרש, היצרן, ארץ המקור וכל התנאים שלהלן.|Comprueba en el envase original el símbolo requerido, el fabricante, el origen y todas las condiciones siguientes.
For those who accept non-Chalav Yisrael milk powder.|לאוכלי אבקת חלב נוכרי.|Para quienes aceptan leche en polvo que no es Jalav Israel.
Barcode matches ARI listing|הברקוד תואם לרישום של ARI|El código coincide con la lista de ARI
Listed by ARI|מופיע ברשימת ARI|En la lista de ARI
Review the current package|בדקו את האריזה שבידכם|Revisa el envase actual
Check the exact package listing|בדקו את הרישום המדויק של האריזה|Comprueba la ficha exacta del envase
Photo identification only|זיהוי לפי תמונה בלבד|Solo identificación por foto
No listing|לא נמצא רישום|Sin registro
Try a shorter brand name or check|נסו שם מותג קצר יותר או בדקו אצל|Prueba una marca más corta o consulta
Verify the brand and size before matching.|ודאו את המותג והגודל לפני ההתאמה.|Verifica la marca y el tamaño antes de confirmar.
ID only|לזיהוי בלבד|Solo identificación
Possible product|מוצר אפשרי|Posible producto
Check official list|בדיקת הרשימה הרשמית|Consultar lista oficial
Scan this package’s barcode|סריקת הברקוד שעל האריזה|Escanear el código del envase
Crop & retry|חיתוך וניסיון חוזר|Recortar y reintentar
New photo|תמונה חדשה|Nueva foto
Compare packaging|השוואת אריזות|Comparar envases
Recognized label text|טקסט שזוהה בתווית|Texto reconocido de la etiqueta
Product name|שם המוצר|Nombre del producto
edit if needed|ניתן לערוך במידת הצורך|edita si hace falta
Brand or product name|מותג או שם המוצר|Marca o nombre del producto
Product, brand or kosher agency|מוצר, מותג או גוף כשרות|Producto, marca o certificador
Remember a confirmed or corrected name|שמירת שם שאושר או תוקן|Recordar un nombre confirmado o corregido
Save confirmed name|שמירת השם שאושר|Guardar nombre confirmado
Loading records…|טוען רשומות…|Cargando registros…
Scan next product|סריקת המוצר הבא|Escanear siguiente producto
Check label details|בדקו את פרטי התווית|Comprueba los datos de la etiqueta
Show more|הצגת תוצאות נוספות|Mostrar más
Checking record…|בודק רישום…|Verificando registro…
Checking import record…|בודק רישום יבוא…|Verificando registro de importación…
Loading conditions…|טוען תנאים…|Cargando condiciones…
Record unavailable|הרישום אינו זמין|Registro no disponible
Compare your package|השוואה לאריזה שבידכם|Compara tu envase
Product check|בדיקת מוצר|Verificación del producto
Product identified|המוצר זוהה|Producto identificado
Check the sealed package|בדקו את האריזה הסגורה|Revisa el envase sellado
Package check|בדיקת אריזה|Verificación del envase
Check your Bamba|בדיקת במבה|Verifica tu Bamba
Check your ice cream|בדיקת גלידה|Verifica tu helado
Product|מוצר|Producto
Hebrew name|שם בעברית|Nombre en hebreo
Manufacturer|יצרן|Fabricante
Importer|יבואן|Importador
Origin|ארץ מקור|Origen
Supervisor|גוף הכשרות|Supervisor
Reference|אסמכתה|Referencia
End date|תום תוקף|Fecha de vencimiento
Classification|סיווג|Clasificación
Label and conditions|תווית ותנאים|Etiqueta y condiciones
Source version|גרסת המקור|Versión de la fuente
Import register|מאגר היבוא|Registro de importaciones
List snapshot|גרסת הרשימה|Versión de la lista
Confirm the exact product, origin, marks and any lot restrictions. Check for updates.|ודאו את המוצר המדויק, המקור, הסמלים והגבלות האצווה. בדקו אם יש עדכונים.|Confirma el producto exacto, el origen, los símbolos y las restricciones de lote. Busca actualizaciones.
I verified the details|בדקתי את הפרטים|Verifiqué los datos
Unsure or different item|יש ספק או שזה מוצר אחר|Tengo dudas o es otro artículo
Search by name|חיפוש לפי שם|Buscar por nombre
Confirmed by you|אושר על ידך|Confirmado por ti
Exact package not verified|האריזה המדויקת לא אומתה|Envase exacto sin verificar
Back to search|חזרה לחיפוש|Volver a buscar
Scan again|סריקה חוזרת|Volver a escanear
Try again|ניסיון חוזר|Reintentar
Personal requirements unverified|הדרישות האישיות לא אומתו|Preferencias personales sin verificar
Saved on this device for every country. Confirm these requirements separately from the listing.|ההעדפות נשמרות במכשיר לכל המדינות. יש לבדוק את הדרישות בנפרד מהרישום.|Se guardan en este dispositivo para todos los países. Verifica estos requisitos por separado.
Mehadrin|מהדרין|Mehadrín
Chalav Yisrael|חלב ישראל|Jalav Israel
Pat Yisrael|פת ישראל|Pat Israel
Bishul Yisrael|בישול ישראל|Bishul Israel
Kosher for Passover|כשר לפסח|Kosher para Pésaj
No kitniyot|ללא קטניות|Sin kitniot
Pareve only|פרווה בלבד|Solo parve
Accepted certifiers (optional)|גופי כשרות מקובלים (לא חובה)|Certificadores aceptados (opcional)
Save preferences|שמירת העדפות|Guardar preferencias
Reset|איפוס|Restablecer
Dashboard|לוח ניהול|Panel
Dashboard unavailable|לוח הניהול לא זמין|Panel no disponible
Automatic|אוטומטי|Automática
Upload pending|ממתין להעלאה|Envío pendiente
Retrying automatically|ניסיון חוזר אוטומטי|Reintento automático
Sending to dashboard…|שולח ללוח הניהול…|Enviando al panel…
Received by dashboard|התקבל בלוח הניהול|Recibido en el panel
Sync now|סנכרון עכשיו|Sincronizar ahora
Configure an HTTPS catalog server using Update offline catalog.|הגדירו שרת קטלוג HTTPS דרך עדכון הקטלוג במכשיר.|Configura un servidor de catálogo HTTPS en Actualizar catálogo sin conexión.
Each scan and selected listing is automatically reported to the administrator at|כל סריקה ורישום שנבחר מדווחים אוטומטית למנהל בכתובת|Cada escaneo y ficha seleccionada se comunica automáticamente al administrador en
Reports include country, time, method, barcode, available product name, result, flags and a random scan ID. Photos, raw label text, typed queries and preferences stay out of reports.|הדוחות כוללים מדינה, זמן, שיטה, ברקוד, שם מוצר אם זמין, תוצאה, סימונים ומזהה סריקה אקראי. תמונות, טקסט גולמי מהתווית, חיפושים שהוקלדו והעדפות אינם נשלחים בדוחות.|Los informes incluyen país, hora, método, código, nombre disponible, resultado, indicadores e identificador aleatorio. No incluyen fotos, texto original de etiquetas, búsquedas escritas ni preferencias.
The server keeps scans for 90 days. This device queues up to 200 pending reports for offline retries.|השרת שומר סריקות למשך 90 יום. המכשיר שומר עד 200 דוחות לשליחה חוזרת כשיש חיבור.|El servidor conserva los escaneos durante 90 días. Este dispositivo guarda hasta 200 informes para reintentar el envío cuando haya conexión.
Reading the label…|קורא את התווית…|Leyendo la etiqueta…
Label text|טקסט מהתווית|Texto de la etiqueta
Check the package|בדקו את האריזה|Revisa el envase
Barcode read|הברקוד נקרא|Código leído
Verify listing|בדקו את הרישום|Verifica la ficha
Check a symbol close-up|בדיקת סמל מקרוב|Ver símbolo de cerca
No clear symbol detected. Try a close-up.|לא זוהה סמל ברור. נסו תקריב.|No se detectó un símbolo claro. Prueba una foto de cerca.
Admin review|בדיקת מנהל|Revisión del administrador
Admin review of a previous scan|בדיקת מנהל של סריקה קודמת|Revisión de un escaneo anterior por el administrador
Check this package|בדקו אריזה זו|Revisa este envase
Barcode and country|ברקוד ומדינה|Código y país
Verify the seal, lot and expiry on this package. Check the official list for restrictions.|בדקו את הסמל, האצווה והתוקף על האריזה. בדקו הגבלות ברשימה הרשמית.|Verifica el sello, el lote y la fecha de vencimiento. Consulta las restricciones en la lista oficial.
Multiple barcodes|זוהו כמה ברקודים|Varios códigos de barras
Free|חינם|Gratis
Free plan|מסלול חינם|Plan gratuito
Plans|מסלולים|Planes
Your plan|המסלול שלי|Tu plan
View plans|הצגת מסלולים|Ver planes
Manage subscriptions|ניהול מינויים|Gestionar suscripciones
Restore purchases|שחזור רכישות|Restaurar compras
Continue scanning|המשך סריקה|Seguir escaneando
Store terms|תנאי החנות|Condiciones de la tienda
Privacy and scan reports|פרטיות ודוחות סריקה|Privacidad e informes de escaneo
14 days, once|14 ימים בתשלום חד־פעמי|14 días, pago único
per year|לשנה|por año
per month|לחודש|por mes
advanced|מתקדם|avanzado
Advanced scan allowance used. Barcode and text searches are still free.|מכסת הסריקות המתקדמות נוצלה. חיפוש לפי טקסט וברקוד עדיין בחינם.|Agotaste los escaneos avanzados. Las búsquedas por texto y código siguen siendo gratuitas.
In-app checks|בדיקות באפליקציה|Verificaciones en la aplicación
Guided checks|בדיקות מודרכות|Verificaciones guiadas
For everyday use only. Check current alerts and consult your rabbi if unsure.|לשימוש שוטף בלבד. בדקו התרעות עדכניות ובמקרה של ספק התייעצו עם הרב שלכם.|Solo para uso cotidiano. Revisa las alertas actuales y consulta a tu rabino si tienes dudas.
`;
  for(const row of rows.trim().split("\n")){
    const [en,he,es]=row.split("|");
    messages.set(en,{he,es});
  }
  let lang;
  function phrase(s){
    if(messages.has(s))return messages.get(s)[lang]||s;
    const match=s.match(/^(\d+) (suggestions|pending|waiting to retry|of 10 advanced scans left)$/);
    if(!match)return s;
    const suffix={
      suggestions:["הצעות","sugerencias"],pending:["בהמתנה","pendientes"],
      "waiting to retry":["ממתינים לניסיון חוזר","en espera de reintento"],
      "of 10 advanced scans left":["מתוך 10 סריקות מתקדמות נותרו","de 10 escaneos avanzados disponibles"]
    };
    return match[1]+" "+suffix[match[2]][lang==="he"?0:1];
  }
  function translate(value){
    if(lang==="en")return value;
    return value.split(" · ").map(part=>part.replace(/^(\s*)(.+?)(\s*)$/u,
      (_,start,s,end)=>start+phrase(s)+end)).join(" · ");
  }
  // Keep the source text for switching back, without rebuilding forms or
  // changing stored identifiers. Scanner dialogs replace nodes asynchronously.
  const sources=new WeakMap();
  function update(node,attr){
    const value=attr?node.getAttribute(attr):node.data;
    if(!value||!value.trim())return;
    let saved=sources.get(node);
    if(!saved){saved={};sources.set(node,saved)}
    const original=saved[attr]?.rendered===value?saved[attr].original:value;
    const rendered=translate(original);
    saved[attr]={original,rendered};
    if(value!==rendered){
      if(attr)node.setAttribute(attr,rendered);
      else node.data=rendered;
    }
  }
  const skip='script,style,svg,bdi,textarea,[translate="no"],#language option,[dir="auto"]:not(input),.item,[onclick^="revisit"]';
  function render(node){
    if(node.nodeType===3){
      if(node.parentElement&&!node.parentElement.closest(skip))update(node,"");
      return;
    }
    if(node.nodeType!==1||node.matches(skip))return;
    update(node,"aria-label");update(node,"placeholder");
    for(const child of node.childNodes)render(child);
  }
  function choose(code){
    lang=["he","es"].includes(code)?code:"en";
    picker.value=lang;
    document.documentElement.lang=lang;
    document.documentElement.dir=lang==="he"?"rtl":"ltr";
    document.title=translate("KosherLens • Product checker");
    render(document.body);
  }
  let initial="en";
  try{initial=localStorage.getItem(key)||initial}catch{}
  choose(initial);
  picker.addEventListener("change",()=>{
    choose(picker.value);
    try{localStorage.setItem(key,lang)}catch{}
  });
  new MutationObserver(records=>{
    for(const record of records){
      if(record.type==="childList"){
        for(const node of record.addedNodes)render(node);
      }else render(record.target);
    }
  }).observe(document.body,{childList:true,subtree:true,characterData:true,attributeFilter:["aria-label","placeholder"]});
})();
