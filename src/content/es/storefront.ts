export const storefront = {
  article: {
    // The moss band between the article and its suggestions, for the
    // holidays: decoration, hidden from screen readers.
    bandGreeting: "¡Felices Fiestas!",
    bandPause: "Pausar la animación",
    addedCapped:
      "Agregamos {added}: con ellos tenés {max}, el máximo por pedido.",
    addToCart: "Agregar al carrito",
    askWhatsapp: "Consultar por WhatsApp",
    share: "Compartir",
    shareCopied: "Enlace copiado: pegalo donde quieras.",
    shareFailed:
      "No pudimos copiar el enlace. Copiá la dirección de arriba del navegador.",
    askWhatsappText: "¡Hola! Te escribo por «{title}»: {url}",
    breadcrumb: "Ruta",
    // Like the header's first link (FER-044).
    catalog: "Catálogo",
    decrease: "Una unidad menos",
    // Beside "Compartir" on the photos, after the way to the shipping page
    // (FER-103): the way to the exchanges page. `{days}` is `EXCHANGE_WINDOW_DAYS`
    // (`src/lib/policy/policy.ts`), which the page and the structured data
    // state too.
    exchanges: "Cambios hasta {days} días",
    gallery: "Fotos de {title}",
    galleryNext: "Foto siguiente",
    galleryPosition: "Foto {current} de {total}",
    galleryRestart: "Volver a la primera foto",
    home: "Home",
    increase: "Una unidad más",
    // After the promotion's mark under the price, leading to its page
    // (FER-092): "3 x $ 600 · Ver la promo".
    promotion: "Ver la promo",
    quantity: "Cantidad",
    related: "También te puede gustar",
    unavailable: "Agotado por ahora",
    unavailableBody:
      "No lo podés agregar al carrito ahora. Escribinos y te avisamos cuando vuelva.",
    zoom: "Ampliar la foto",
    zoomClose: "Cerrar la foto ampliada",
  },
  articleCard: {
    badgeNew: "Nuevo",
    noImage: "Sin foto",
    // A promotion's mark on the photo (FER-092): what a screen reader hears
    // before the rule, then the rule as the store says it, "3 x $ 600".
    promotion: "En promo:",
    promotionRule: "{quantity} x {price}",
    unavailable: "Agotado",
  },
  banner: {
    shopNow: "Comprar ahora",
  },
  cart: {
    // The empty cart's way on, in the panel and on the checkout page.
    browse: "Ver el catálogo",
    checkout: {
      name: "Tu nombre",
      nameRequired: "Escribí tu nombre.",
      nameTooLong: "El nombre puede tener hasta 80 letras.",
      note: "Nota para la tienda (opcional)",
      notePlaceholder: "Por ejemplo, a qué hora te queda bien.",
      noteTooLong: "La nota puede tener hasta 500 letras.",
      phone: "Tu celular",
      phoneHint: "Te escriben por WhatsApp para coordinar la entrega.",
      phoneInvalid: "Escribí un celular, por ejemplo 099 123 456.",
      submit: "Hacer el pedido",
      submitting: "Enviando el pedido…",
      title: "Tus datos",
    },
    // The dialog that asks before the order is sent (FER-050).
    confirm: {
      back: "Volver",
      confirm: "Confirmar pedido",
      description:
        "Revisá que esté todo bien: te escribimos a ese celular por WhatsApp.",
      name: "Nombre",
      phone: "Celular",
      // What the promotions take off the order (FER-091).
      saving: "Ahorrás",
      title: "¿Confirmás el pedido?",
      total: "Total",
      units: "Unidades",
    },
    decrease: "Una unidad menos de {title}",
    empty: "Tu carrito está vacío.",
    errors: {
      blocked:
        "Quitá los artículos que ya no se pueden comprar para hacer el pedido.",
      changed:
        "Algo cambió en tu carrito mientras lo mirabas. Revisalo y volvé a enviar.",
      failed: "No pudimos enviar el pedido. Probá de nuevo.",
      refresh: "No pudimos traer los precios de ahora.",
      refused:
        "No pudimos aceptar este pedido. Si sigue pasando, escribile a la tienda.",
      retry: "Probar de nuevo",
      tooMany:
        "Ya hiciste varios pedidos en poco tiempo. Probá de nuevo en {minutes} min.",
    },
    flags: {
      goneTitle: "Artículo que ya no está a la venta",
      priceChanged: "El precio cambió: antes {before}.",
      unavailable: "Agotado por ahora.",
    },
    increase: "Una unidad más de {title}",
    loading: "Trayendo los precios de ahora…",
    // The checkout page (FER-045): the order's summary, then the form.
    page: {
      edit: "Editar el carrito",
      lineQuantity: "{quantity} × {price}",
      summary: "Resumen",
      title: "Tu pedido",
    },
    // The side panel that adding and the header's cart open (FER-045).
    panel: {
      added: "Agregaste {title} al carrito.",
      close: "Cerrar",
      keepShopping: "Seguir comprando",
      placeOrder: "Hacer el pedido",
      // The title's name for a screen reader, which hears the units.
      units: "Tu carrito, {count} unidades",
      unitsOne: "Tu carrito, 1 unidad",
    },
    // What the cart's promotions take off, and the push for one more
    // article (FER-091): {rule} is the promotion's own words, "3 x $ 600".
    promotions: {
      // The row under the message (FER-094): articles that complete the
      // combo, each with its button, named with the article.
      add: "Agregar",
      addTitle: "Agregar: {title}",
      discount: "Promo {rule}",
      discountAmount: "−{amount}",
      discountMany: "{count} promos de {rule}",
      nudge: "Agregá un artículo más y aprovechá {count} promos de {rule}",
      nudgeOne: "Agregá un artículo más y aprovechá la promo de {rule}",
      see: "Ver la promo",
      rule: "{quantity} x {price}",
      suggestions: "Completá la promo {rule} con uno de estos:",
    },
    quantity: "Cantidad de {title}",
    remove: "Quitar {title}",
    removed: "Quitaste {title} del carrito.",
    subtotal: "Total",
    title: "Tu carrito",
    unitPrice: "{price} c/u",
  },
  catalog: {
    addFailed: "No pudimos agregarlo. Probá de nuevo.",
    added: "Agregado al carrito.",
    atMax: "Ya tenés {max} de este artículo, el máximo por pedido.",
    cartFull: "El carrito ya tiene {max} artículos distintos, el máximo.",
    categories: "Categorías",
    allCategories: "Todas",
    breadcrumb: "Ruta",
    // A category's and a group's page, when the admin wrote no text of
    // their own (FER-043).
    categoryDescription:
      "Comprá {name} en {store}. Mirá los precios y hacé tu pedido online.",
    groupDescription:
      "Comprá {name} en {store}: {categories}. Mirá los precios y hacé tu pedido online.",
    home: "Home",
    clear: "Limpiar",
    closeFilters: "Cerrar los filtros",
    description: "Todos los artículos de {store}.",
    empty: {
      body: "Volvé pronto: la tienda está cargando su catálogo.",
      title: "Todavía no hay artículos",
    },
    filter: "Filtrar",
    // The button's whole name with filters chosen (FER-044): on screen it
    // reads "Filtrar (2)".
    filterCount: "Filtrar, {count} filtros elegidos",
    filterCountOne: "Filtrar, 1 filtro elegido",
    filteredDescription: "{selection}, en {store}.",
    loadFailed: "No pudimos cargar más artículos.",
    loadMore: "Cargar más",
    // Said to a screen reader as each page arrives (FER-044).
    loaded: "Se cargaron {count} artículos más; ya ves {total}.",
    loadedAll: "Ya están todos.",
    loadedOne: "Se cargó 1 artículo más; ya ves {total}.",
    loading: "Cargando…",
    noResults: {
      body: "Probá con otra búsqueda o quitá algún filtro.",
      clear: "Ver todo el catálogo",
      title: "No encontramos nada",
    },
    retry: "Probar de nuevo",
    searchResult: "«{q}»",
    showResults: "Ver resultados",
    sort: {
      // Before the current sort on its button: "Ordenar por: Más nuevos".
      label: "Ordenar por:",
      newest: "Más nuevos",
      // The store's own order, the default (FER-044): chosen, the button
      // names no sort and reads only the prompt.
      position: "Destacados",
      price_asc: "Precio: menor a mayor",
      price_desc: "Precio: mayor a menor",
      prompt: "Ordenar por",
    },
    title: "Catálogo",
  },
  home: {
    // The two rows the store curates by hand (FER-020).
    bestSellers: "Más vendidos",
    browse: "Ver el catálogo",
    featured: "Destacados",
  },
  // The "how to buy" block of a page (FER-076): three steps, in order, then
  // how to pay and the way into the catalog.
  howToBuy: {
    // The block's name for a screen reader (FER-086); the contact page
    // shows `title` over its own steps.
    label: "Cómo comprar",
    steps: {
      cart: {
        text: "Dejá tu nombre y tu celular.",
        title: "Agregá al carrito",
      },
      choose: {
        text: "Mirá el catálogo en la web.",
        title: "Elegí",
      },
      delivery: {
        text: "En el puesto o te lo mandamos.",
        title: "Te lo entregamos",
      },
      pay: {
        text: "Aceptamos todos los medios de pago.",
        title: "Pagá como quieras",
      },
    },
    title: "Comprá en 3 pasos",
  },
  // How an order is paid, said by the footer and the contact page.
  payments: {
    cards: "Tarjetas de crédito y débito",
    cash: "Efectivo",
    mercadoPago: "Mercado Pago",
    title: "Pagás con",
    transfer: "Transferencia bancaria",
  },
  // The contact page (FER-080): how to reach the store, from its settings.
  contact: {
    browse: "Ver el catálogo",
    // The page's description for search engines and share cards.
    description:
      "Cómo contactar a {store}: WhatsApp, redes y dónde encontrarnos.",
    follow: "Seguinos",
    lead: "Escribinos, pasá por el puesto o seguinos en las redes.",
    // For a store that has loaded no way to reach it yet.
    none: "Todavía no cargamos nuestros datos de contacto. Mientras tanto, mirá el catálogo y hacé tu pedido desde acá.",
    title: "Contacto",
    whatsappBody:
      "Es la forma más rápida: preguntanos por un artículo, por tu pedido o por la entrega.",
    whatsappTitle: "Escribinos por WhatsApp",
  },
  cover: {
    goTo: "Ver la portada {current}",
    label: "Portada",
    pause: "Pausar la portada",
  },
  marquee: {
    pause: "Pausar la banda en movimiento",
  },
  order: {
    code: "Tu código de pedido",
    contactStore: "Escribirle a la tienda",
    contactStoreText: "¡Hola! Hice el pedido {code}.",
    items: "Lo que pediste",
    keepShopping: "Seguir mirando la tienda",
    next: "La tienda te va a escribir al {phone} para coordinar el pago y la entrega. Guardá este enlace: acá ves cómo va tu pedido.",
    note: "Tu nota",
    // The row under the band (FER-051): one category's articles, at random.
    orderAgain: "Hacé todos los pedidos que quieras",
    received: "¡Recibimos tu pedido!",
    status: "Estado",
    statuses: {
      delivered: "Entregado",
      packed: "Preparado: listo para entregar",
      received: "Recibido: la tienda lo va a preparar",
      undeliverable: "No se pudo entregar: la tienda te va a escribir",
    },
    title: "Pedido {code}",
    total: "Total",
  },
  // A list's page (FER-096), at `/<slug>`.
  collection: {
    // The way on from a list with nothing to show yet.
    browse: "Ver el catálogo",
    // Its description for search engines when the admin wrote none and it
    // has no intro text in the page's language.
    description: "{name} en {store}. Mirá los precios y hacé tu pedido online.",
    empty: "Esta lista todavía no tiene artículos a la venta.",
    // The other lists, at the end of its page (Lucas, 2026-11-30).
    keepExploring: "Seguí recorriendo",
  },
  // A promotion's page (FER-093), at `/promos/<slug>`.
  promotion: {
    articles: "Artículos de la promo",
    // What its own share card shows (FER-099), said to whoever cannot see
    // it: "Promo feria 3 x 600: 3 x $ 600 en LR Market".
    cardAlt: "{name}: {rule} en {store}",
    cardAltUnnamed: "{rule} en {store}",
    // Its description for search engines when the admin wrote none.
    description:
      "{rule} en {store}: llevá {quantity} artículos de la promo por {price}.",
    empty: "Esta promo todavía no tiene artículos a la venta.",
    terms: "Bases y condiciones",
  },
  // A page of the store built from sections (FER-060).
  page: {
    // Its description for search engines when the admin wrote none.
    description: "{name} en {store}. Mirá los precios y hacé tu pedido online.",
    draft:
      "Borrador: la ves porque iniciaste sesión. El público todavía no la ve.",
    empty: "Esta página todavía no muestra nada.",
  },
  price: {
    previous: "Antes {price}",
  },
  row: {
    next: "Ver más de {title}",
    restart: "Volver al principio de {title}",
    viewAll: "Ver todo",
    viewAllOf: "Ver todo: {title}",
  },
  shell: {
    cartCount: "Carrito, {count} unidades",
    cartCountOne: "Carrito, 1 unidad",
    cartEmpty: "Carrito, vacío",
    catalog: "Catálogo",
    // The footer's contact block (FER-078): where the store is, WhatsApp
    // and the social links.
    contact: "Contacto",
    // The footer's link to the contact page (FER-080), under "Ayuda".
    contactPage: "Página de contacto",
    closeMenu: "Cerrar el menú",
    // The first link of a group's list on the header's line (FER-044): the
    // group's own page.
    groupAll: "Ver todo",
    // The button beside a group in the phone's menu (FER-043).
    groupToggle: "{name}: sus categorías",
    copyright: "© {store}",
    credit: "Hecho por Lucas Regalado",
    error: {
      body: "Algo falló al mostrar esta página. Probá de nuevo; si sigue pasando, escribinos.",
      retry: "Probar de nuevo",
      title: "No pudimos mostrar esta página",
    },
    footer: "Pie de la tienda",
    help: "Ayuda",
    home: "Home",
    // How to buy, in one line: the block's three steps (FER-076).
    howToOrder:
      "Elegí en el catálogo, agregá al carrito con tu nombre y tu celular, y coordinamos el pago y la entrega: retirás en el puesto o te lo mandamos.",
    instagram: "Instagram de {store}",
    // Over the store's own line that says where to find it (FER-078).
    location: "Dónde encontrarnos",
    logo: "{brand}, ir a la home",
    menu: "Menú",
    // The logo at the top of the phone menu, which leads home (FER-050).
    menuLogo: "{brand}, home",
    navigation: "Secciones de la tienda",
    newTab: "(se abre en otra pestaña)",
    // The policy pages (FER-103): each one's title, and its link's words
    // in the footer's "Ayuda", on an article and on the contact page.
    policies: {
      exchanges: "Cambios y devoluciones",
      shipping: "Envíos y entregas",
      terms: "Términos y condiciones",
    },
    // An address the site does not answer: what happened, then the way on
    // to the catalog (FER-069).
    notFound: {
      back: "Volver a la home de la tienda",
      body: "Puede que el enlace sea viejo o que ese artículo ya no esté a la venta. Todo lo que tenemos sigue en el catálogo.",
      catalog: "Ver el catálogo",
      eyebrow: "Error 404",
      title: "Esta página no existe",
    },
    search: "Buscar en la tienda",
    searchClose: "Cerrar la búsqueda",
    searchField: "Buscar artículos",
    searchPlaceholder: "Buscá lo que quieras",
    searchSubmit: "Buscar",
    shop: "Tienda",
    skipToContent: "Saltar al contenido",
    // Under the footer's logo, in Pepe's own words (Lucas, 2026-11-18,
    // FER-044). It stays code: the company settings (FER-014) do not edit it.
    story: {
      signature: "Pepe",
      text: "Hace más de 20 años que mi familia arma su puesto en la feria navideña. Empecé ayudando a mis padres y hace unos 10 años tengo el mío. Vendimos de todo: zapatos, ropa, juguetes, perfumes. Este año venimos con bijouterie y pistolas de burbujas: pasá por el puesto 86 o pedí desde acá.",
    },
    tiktok: "TikTok de {store}",
    // Before the store's number, which the link shows in its local form.
    whatsapp: "WhatsApp",
  },
};
