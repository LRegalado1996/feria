import type { Dictionary } from "@/content/es";

export const storefront: Dictionary["storefront"] = {
  article: {
    // The moss band between the article and its suggestions, for the
    // holidays: decoration, hidden from screen readers.
    bandGreeting: "Happy Holidays!",
    bandPause: "Pause the animation",
    addedCapped:
      "Added {added}: with them you have {max}, the most an order takes.",
    addToCart: "Add to cart",
    askWhatsapp: "Ask on WhatsApp",
    share: "Share",
    shareCopied: "Link copied: paste it anywhere.",
    shareFailed:
      "We couldn't copy the link. Copy the address from the browser's bar.",
    askWhatsappText: "Hi! I'm writing about “{title}”: {url}",
    breadcrumb: "Breadcrumb",
    catalog: "Catalog",
    decrease: "One unit less",
    exchanges: "Exchanges within {days} days",
    gallery: "Photos of {title}",
    galleryNext: "Next photo",
    galleryPosition: "Photo {current} of {total}",
    galleryRestart: "Back to the first photo",
    home: "Home",
    increase: "One unit more",
    promotion: "See the deal",
    quantity: "Quantity",
    related: "You may also like",
    unavailable: "Sold out for now",
    unavailableBody:
      "You cannot add it to the cart now. Write to us and we will tell you when it is back.",
    zoom: "Enlarge the photo",
    zoomClose: "Close the enlarged photo",
  },
  articleCard: {
    badgeNew: "New",
    noImage: "No photo",
    promotion: "On offer:",
    promotionRule: "{quantity} for {price}",
    unavailable: "Sold out",
  },
  banner: {
    shopNow: "Shop now",
  },
  cart: {
    browse: "Browse the catalog",
    checkout: {
      name: "Your name",
      nameRequired: "Write your name.",
      nameTooLong: "The name can be up to 80 characters.",
      note: "Note for the store (optional)",
      notePlaceholder: "For example, what time suits you.",
      noteTooLong: "The note can be up to 500 characters.",
      phone: "Your mobile",
      phoneHint: "The store writes to you on WhatsApp to arrange delivery.",
      phoneInvalid: "Write a mobile number, for example +598 99 123 456.",
      submit: "Place the order",
      submitting: "Sending the order…",
      title: "Your details",
    },
    confirm: {
      back: "Go back",
      confirm: "Confirm order",
      description:
        "Check that everything is right: we write to that mobile on WhatsApp.",
      name: "Name",
      phone: "Mobile",
      saving: "You save",
      title: "Confirm your order?",
      total: "Total",
      units: "Units",
    },
    decrease: "One unit less of {title}",
    empty: "Your cart is empty.",
    errors: {
      blocked:
        "Remove the articles that can no longer be bought to place the order.",
      changed:
        "Something in your cart changed while you were looking. Check it and send again.",
      failed: "We could not send the order. Try again.",
      refresh: "We could not fetch the current prices.",
      refused:
        "We could not accept this order. If it keeps happening, write to the store.",
      retry: "Try again",
      tooMany:
        "You placed several orders in a short time. Try again in {minutes} min.",
    },
    flags: {
      goneTitle: "Article no longer for sale",
      priceChanged: "The price changed: it was {before}.",
      unavailable: "Sold out for now.",
    },
    increase: "One unit more of {title}",
    loading: "Fetching the current prices…",
    page: {
      edit: "Edit the cart",
      lineQuantity: "{quantity} × {price}",
      summary: "Summary",
      title: "Your order",
    },
    panel: {
      added: "You added {title} to your cart.",
      close: "Close",
      keepShopping: "Keep shopping",
      placeOrder: "Place the order",
      units: "Your cart, {count} units",
      unitsOne: "Your cart, 1 unit",
    },
    promotions: {
      add: "Add",
      addTitle: "Add: {title}",
      discount: "Promo {rule}",
      discountAmount: "−{amount}",
      discountMany: "{count} combos of {rule}",
      nudge: "Add one more article to get {count} combos of {rule}",
      nudgeOne: "Add one more article to get the {rule} deal",
      see: "See the deal",
      rule: "{quantity} for {price}",
      suggestions: "Complete the {rule} deal with one of these:",
    },
    quantity: "Quantity of {title}",
    remove: "Remove {title}",
    removed: "You removed {title} from the cart.",
    subtotal: "Total",
    title: "Your cart",
    unitPrice: "{price} each",
  },
  catalog: {
    addFailed: "We could not add it. Try again.",
    added: "Added to cart.",
    atMax: "You already have {max} of this article, the most an order takes.",
    cartFull:
      "The cart already holds {max} different articles, the most it takes.",
    categories: "Categories",
    allCategories: "All",
    breadcrumb: "Breadcrumb",
    categoryDescription:
      "Shop {name} at {store}. See the prices and order online.",
    groupDescription:
      "Shop {name} at {store}: {categories}. See the prices and order online.",
    home: "Home",
    clear: "Clear",
    closeFilters: "Close the filters",
    description: "Every article of {store}.",
    empty: {
      body: "Come back soon: the store is loading its catalog.",
      title: "No articles yet",
    },
    filter: "Filter",
    filterCount: "Filter, {count} filters chosen",
    filterCountOne: "Filter, 1 filter chosen",
    filteredDescription: "{selection}, at {store}.",
    loadFailed: "We could not load more articles.",
    loadMore: "Load more",
    loaded: "{count} more articles loaded; showing {total}.",
    loadedAll: "That is all of them.",
    loadedOne: "1 more article loaded; showing {total}.",
    loading: "Loading…",
    noResults: {
      body: "Try another search or remove a filter.",
      clear: "See the whole catalog",
      title: "Nothing found",
    },
    retry: "Try again",
    searchResult: "“{q}”",
    showResults: "See results",
    sort: {
      label: "Sort by:",
      newest: "Newest",
      position: "Featured",
      price_asc: "Price: low to high",
      price_desc: "Price: high to low",
      prompt: "Sort by",
    },
    title: "Catalog",
  },
  home: {
    bestSellers: "Best sellers",
    browse: "See the catalog",
    featured: "Featured",
  },
  howToBuy: {
    // The block's name for a screen reader (FER-086); the contact page
    // shows `title` over its own steps.
    label: "How to buy",
    steps: {
      cart: {
        text: "Leave your name and mobile.",
        title: "Add to cart",
      },
      choose: {
        text: "Browse the catalog on the site.",
        title: "Choose",
      },
      delivery: {
        text: "At the stall, or we send it.",
        title: "We deliver it",
      },
      pay: {
        text: "We take every way to pay.",
        title: "Pay your way",
      },
    },
    title: "Buy in 3 steps",
  },
  payments: {
    cards: "Credit and debit cards",
    cash: "Cash",
    mercadoPago: "Mercado Pago",
    title: "Pay with",
    transfer: "Bank transfer",
  },
  contact: {
    browse: "See the catalog",
    description:
      "How to contact {store}: WhatsApp, social profiles and where to find us.",
    follow: "Follow us",
    lead: "Write to us, stop by the stall or follow us.",
    none: "We have not added our contact details yet. Meanwhile, browse the catalog and order from here.",
    title: "Contact",
    whatsappBody:
      "It is the fastest way: ask us about an article, your order or the delivery.",
    whatsappTitle: "Write to us on WhatsApp",
  },
  cover: {
    goTo: "Show cover {current}",
    label: "Cover",
    pause: "Pause the cover",
  },
  marquee: {
    pause: "Pause the moving band",
  },
  order: {
    code: "Your order code",
    contactStore: "Write to the store",
    contactStoreText: "Hi! I placed order {code}.",
    items: "What you ordered",
    keepShopping: "Keep browsing the store",
    next: "The store will write to you at {phone} to arrange payment and delivery. Keep this link: it shows how your order is going.",
    note: "Your note",
    orderAgain: "Order as often as you like",
    received: "We received your order!",
    status: "Status",
    statuses: {
      delivered: "Delivered",
      packed: "Packed: ready to deliver",
      received: "Received: the store will pack it",
      undeliverable: "Could not be delivered: the store will write to you",
    },
    title: "Order {code}",
    total: "Total",
  },
  // A list's page (FER-096), at `/en/<slug>`.
  collection: {
    browse: "See the catalog",
    description: "{name} at {store}. See the prices and order online.",
    empty: "This list has no articles for sale yet.",
    keepExploring: "Keep exploring",
  },
  // A promotion's page (FER-093), at `/promos/<slug>`.
  promotion: {
    articles: "Articles in the promotion",
    // What its own share card shows (FER-099), said to whoever cannot see
    // it: "Fair deal 3 for 600: 3 for UYU 600 at LR Market".
    cardAlt: "{name}: {rule} at {store}",
    cardAltUnnamed: "{rule} at {store}",
    // Its description for search engines when the admin wrote none.
    description:
      "{rule} at {store}: take {quantity} articles of the promotion for {price}.",
    empty: "This promotion has no articles for sale yet.",
    terms: "Terms and conditions",
  },
  // A page of the store built from sections (FER-060).
  page: {
    // Its description for search engines when the admin wrote none.
    description: "{name} at {store}. See the prices and order online.",
    draft:
      "Draft: you see it because you are signed in. The public does not see it yet.",
    empty: "This page shows nothing yet.",
  },
  price: {
    previous: "Was {price}",
  },
  row: {
    next: "See more of {title}",
    restart: "Back to the start of {title}",
    viewAll: "See all",
    viewAllOf: "See all: {title}",
  },
  shell: {
    cartCount: "Cart, {count} items",
    cartCountOne: "Cart, 1 item",
    cartEmpty: "Cart, empty",
    catalog: "Catalog",
    closeMenu: "Close the menu",
    contact: "Contact",
    contactPage: "Contact page",
    groupAll: "View all",
    groupToggle: "{name}: its categories",
    copyright: "© {store}",
    credit: "Made by Lucas Regalado",
    error: {
      body: "Something failed while showing this page. Try again; if it keeps happening, write to us.",
      retry: "Try again",
      title: "We could not show this page",
    },
    footer: "Store footer",
    help: "Help",
    home: "Home",
    howToOrder:
      "Choose from the catalog, add to the cart with your name and your mobile number, and we arrange payment and delivery: pick it up at the stall or we send it to you.",
    instagram: "{store} on Instagram",
    location: "Where to find us",
    logo: "{brand}, go to the home page",
    menu: "Menu",
    // The logo at the top of the phone menu, which leads home (FER-050).
    menuLogo: "{brand}, home",
    navigation: "Store sections",
    newTab: "(opens in a new tab)",
    policies: {
      exchanges: "Exchanges and returns",
      shipping: "Shipping and delivery",
      terms: "Terms and conditions",
    },
    notFound: {
      back: "Back to the store's home",
      body: "The link may be old, or that article may no longer be for sale. Everything we have is still in the catalog.",
      catalog: "See the catalog",
      eyebrow: "Error 404",
      title: "This page doesn't exist",
    },
    search: "Search the store",
    searchClose: "Close the search",
    searchField: "Search articles",
    searchPlaceholder: "Search for anything",
    searchSubmit: "Search",
    shop: "Shop",
    skipToContent: "Skip to content",
    story: {
      signature: "Pepe",
      text: "For more than 20 years my family has set up its stall at the Christmas fair. I started out helping my parents, and for about 10 years now I have had my own. We have sold a bit of everything: shoes, clothes, toys, perfumes. This year we are bringing jewelry and bubble guns: come by stall 86 or order from here.",
    },
    tiktok: "{store} on TikTok",
    whatsapp: "WhatsApp",
  },
};
