/** The admin's lists of articles (FER-095): the lists, a new one and its screen. */
export const lists = {
  add: "Nueva lista",
  articleCount: "{count} artículos",
  articleCountNone: "Sin artículos",
  articleCountOne: "1 artículo",
  articles: {
    added: "Sumado: {title}",
    addOne: "Sumar: {title}",
    count: "{count} de {max}",
    description:
      "Los artículos de la lista, en el orden en que se ven. Un artículo puede estar en varias listas y sigue en su categoría.",
    down: "Bajar: {title}",
    draft: "Borrador",
    empty: "Todavía no tiene artículos. Buscalos acá arriba para sumarlos.",
    full: "La lista llegó a {max} artículos: sacá uno para sumar otro.",
    gone: "Ya no está en la tienda: sacalo de la lista para poder guardarla.",
    goneTitle: "Artículo borrado",
    heading: "Artículos",
    moved: "«{title}» quedó en el lugar {position} de {total}.",
    remove: "Sacar de la lista: {title}",
    removed: "Sacado: {title}",
    search: "Buscar un artículo para sumar",
    searchEmpty: "No hay artículos con ese nombre fuera de la lista.",
    searchMore: "Seguí escribiendo para ver más.",
    soldOut: "Agotado",
    untitled: "Sin título",
    up: "Subir: {title}",
  },
  create: {
    cancel: "Cancelar",
    close: "Cerrar",
    created: "Lista creada. Ahora sumale artículos.",
    description:
      "Poné su nombre. Después le sumás los artículos, la portada y los textos de su página.",
    failed: "No pudimos crear la lista. Probá de nuevo.",
    pending: "Creando…",
    submit: "Crear lista",
    title: "Nueva lista",
  },
  delete: "Borrar: {name}",
  deleteConfirm: "Borrar",
  deleted: "Lista borrada.",
  deleteDescription:
    "Se borra «{name}», con su página y sus filas en otras páginas. Sus artículos siguen en la tienda y en sus categorías.",
  deletePending: "Borrando…",
  deleteTitle: "¿Borrar la lista?",
  description:
    "Listas de artículos que armás a mano, en el orden que quieras, aparte de las categorías: «Verano», «Ojo turco», «Iniciales». Cada una tiene su dirección, como una categoría.",
  down: "Bajar: {name}",
  draft: "Borrador",
  edit: "Editar: {name}",
  editor: {
    back: "Listas",
    danger: {
      button: "Borrar la lista",
      description:
        "Se van su página y sus filas en otras páginas. Sus artículos siguen en la tienda y en sus categorías.",
      heading: "Borrar la lista",
    },
    errors: {
      gone: "Esta lista ya no existe.",
      load: "No pudimos cargar la lista.",
    },
  },
  empty: "Todavía no hay listas. Creá la primera con «Nueva lista».",
  errors: {
    delete: "No pudimos borrar la lista. Probá de nuevo.",
    load: "No pudimos cargar las listas.",
    reorder: "No pudimos cambiar el orden. Probá de nuevo.",
  },
  fields: {
    cover: "Portada para computadora",
    coverAltEn: "Qué muestra la portada, en inglés",
    coverAltEs: "Qué muestra la portada, en español",
    coverPhone: "Portada para celular",
    coverPhoneHint: "Opcional. Sin ella, el celular muestra la de computadora.",
    coverPhoneNeedsComputer: "Primero subí la portada para computadora.",
    descriptionEn: "Texto de presentación en inglés",
    descriptionEs: "Texto de presentación en español",
    descriptionHint:
      "Va arriba de los artículos, en la página de la lista. Texto simple: separá los párrafos con una línea en blanco.",
    isPublished: "Publicada",
    isPublishedHint:
      "Sin publicar, la lista no tiene página ni se muestra en ninguna fila: armala tranquilo antes.",
    nameEn: "Nombre en inglés",
    nameEs: "Nombre en español",
    seoDescriptionEn: "Descripción para buscadores en inglés",
    seoDescriptionEs: "Descripción para buscadores en español",
    seoHint:
      "Opcional: si los dejás vacíos, se arman con el nombre y el texto de presentación.",
    seoTitleEn: "Título para buscadores en inglés",
    seoTitleEs: "Título para buscadores en español",
    slug: "Dirección",
    slugHint:
      "La página de la lista queda en /{slug}, y en inglés en /en/{slug}. Minúsculas, números y guiones.",
  },
  form: {
    failed:
      "No pudimos guardar la lista. Lo que escribiste sigue acá: probá de nuevo.",
    heading: "La lista",
    missing:
      "Un artículo de la lista ya no está en la tienda. Sacalo y guardá de nuevo.",
    pageHeading: "Su página",
    pending: "Guardando…",
    saved: "Lista guardada.",
    slugTaken: "Ya hay una página, una lista o una categoría en esa dirección.",
    submit: "Guardar",
  },
  list: "Listas de la tienda",
  moved: "«{name}» quedó en el lugar {position} de {total}.",
  published: "Publicada",
  title: "Listas",
  up: "Subir: {name}",
  validation: {
    altTooLong: "Usá hasta 200 caracteres.",
    descriptionTooLong: "Usá hasta 1000 caracteres.",
    englishNeedsName:
      "Poné el nombre en inglés para usar los textos en inglés.",
    nameRequired: "Poné un nombre.",
    nameTooLong: "Usá hasta 60 caracteres.",
    productsTooMany: "Una lista tiene hasta 60 artículos.",
    seoDescriptionTooLong: "Usá hasta 160 caracteres.",
    seoTitleTooLong: "Usá hasta 70 caracteres.",
    slugInvalid:
      "Usá letras minúsculas, números y guiones, y una dirección que la tienda no use.",
  },
};
