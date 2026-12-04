import type { Dictionary } from "@/content/es";

export const lists: Dictionary["lists"] = {
  add: "New list",
  articleCount: "{count} articles",
  articleCountNone: "No articles",
  articleCountOne: "1 article",
  articles: {
    added: "Added: {title}",
    addOne: "Add: {title}",
    count: "{count} of {max}",
    description:
      "The list's articles, in the order they show. An article can be in several lists and stays in its category.",
    down: "Move down: {title}",
    draft: "Draft",
    empty: "No articles yet. Search for them above to add them.",
    full: "The list has reached {max} articles: take one out to add another.",
    gone: "It is no longer in the store: take it out of the list to save it.",
    goneTitle: "Deleted article",
    heading: "Articles",
    moved: "“{title}” is now in place {position} of {total}.",
    remove: "Take out of the list: {title}",
    removed: "Taken out: {title}",
    search: "Search for an article to add",
    searchEmpty: "No article outside the list has that name.",
    searchMore: "Keep typing to see more.",
    soldOut: "Sold out",
    untitled: "Untitled",
    up: "Move up: {title}",
  },
  create: {
    cancel: "Cancel",
    close: "Close",
    created: "List created. Now add its articles.",
    description:
      "Give it a name. Then add its articles, its cover and its page's texts.",
    failed: "We couldn't create the list. Try again.",
    pending: "Creating…",
    submit: "Create list",
    title: "New list",
  },
  delete: "Delete: {name}",
  deleteConfirm: "Delete",
  deleted: "List deleted.",
  deleteDescription:
    "“{name}” is deleted, with its page and its rows on other pages. Its articles stay in the store and in their categories.",
  deletePending: "Deleting…",
  deleteTitle: "Delete the list?",
  description:
    "Lists of articles you put together by hand, in the order you want, apart from the categories: “Summer”, “Evil eye”, “Initials”. Each one has its own address, like a category.",
  down: "Move down: {name}",
  draft: "Draft",
  edit: "Edit: {name}",
  editor: {
    back: "Lists",
    danger: {
      button: "Delete the list",
      description:
        "Its page and its rows on other pages go. Its articles stay in the store and in their categories.",
      heading: "Delete the list",
    },
    errors: {
      gone: "This list no longer exists.",
      load: "We couldn't load the list.",
    },
  },
  empty: "No lists yet. Create the first one with “New list”.",
  errors: {
    delete: "We couldn't delete the list. Try again.",
    load: "We couldn't load the lists.",
    reorder: "We couldn't change the order. Try again.",
  },
  fields: {
    cover: "Cover for computers",
    coverAltEn: "What the cover shows, in English",
    coverAltEs: "What the cover shows, in Spanish",
    coverPhone: "Cover for phones",
    coverPhoneHint: "Optional. Without it, phones show the computer one.",
    coverPhoneNeedsComputer: "Upload the cover for computers first.",
    descriptionEn: "Intro text in English",
    descriptionEs: "Intro text in Spanish",
    descriptionHint:
      "It goes above the articles, on the list's page. Plain text: leave a blank line between paragraphs.",
    isPublished: "Published",
    isPublishedHint:
      "Unpublished, the list has no page and shows in no row: put it together first.",
    nameEn: "Name in English",
    nameEs: "Name in Spanish",
    seoDescriptionEn: "Description for search engines in English",
    seoDescriptionEs: "Description for search engines in Spanish",
    seoHint:
      "Optional: left empty, they are made from the name and the intro text.",
    seoTitleEn: "Title for search engines in English",
    seoTitleEs: "Title for search engines in Spanish",
    slug: "Address",
    slugHint:
      "The list's page is at /{slug}, and in English at /en/{slug}. Lowercase letters, numbers and hyphens.",
  },
  form: {
    failed:
      "We couldn't save the list. What you typed is still here: try again.",
    heading: "The list",
    missing:
      "An article of the list is no longer in the store. Take it out and save again.",
    pageHeading: "Its page",
    pending: "Saving…",
    saved: "List saved.",
    slugTaken: "Another page, list or category already has that address.",
    submit: "Save",
  },
  list: "The store's lists",
  moved: "“{name}” is now in place {position} of {total}.",
  published: "Published",
  title: "Lists",
  up: "Move up: {name}",
  validation: {
    altTooLong: "Use up to 200 characters.",
    descriptionTooLong: "Use up to 1000 characters.",
    englishNeedsName: "Name the list in English to use the English texts.",
    nameRequired: "Enter a name.",
    nameTooLong: "Use up to 60 characters.",
    productsTooMany: "A list holds up to 60 articles.",
    seoDescriptionTooLong: "Use up to 160 characters.",
    seoTitleTooLong: "Use up to 70 characters.",
    slugInvalid:
      "Use lowercase letters, numbers and hyphens, and an address the store doesn't use.",
  },
};
