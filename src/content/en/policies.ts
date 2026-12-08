import type { PoliciesCopy } from "@/content/es/policies";

/**
 * The English words of the store's policy pages (FER-103), held to the
 * Spanish shape and approved by Lucas with them: not reworded here. What a
 * sentence takes is said beside the Spanish ones (`@/content/es/policies`).
 */
export const policies: PoliciesCopy = {
  atWhatsapp: " at {whatsapp}",
  links: {
    contactPage: "contact page",
    exchangesPage: "exchanges and returns page",
    shippingPage: "shipping and delivery page",
  },
  pages: {
    exchanges: {
      closing: "Questions? Message us on WhatsApp{atWhatsapp}.",
      description:
        "You have {days} days to exchange your {store} purchase. Also how to withdraw from an online purchase and what we do if an item arrives faulty.",
      lead: "We want you to be happy with what you bought. If it is not what you expected, there is a solution.",
      sections: [
        {
          body: [
            "You can exchange any item within {days} calendar days of receiving it.",
            [
              "The item must be unused, in the same condition you received it and with its box or packaging.",
              "Tell us your order number.",
              "You can exchange it for another item or for a voucher of the same value, to use in the store.",
              "If the item you choose costs more, you pay the difference. If it costs less, you keep a voucher for the difference.",
            ],
          ],
          id: "cambios",
          title: "Exchanges: you have {days} days",
        },
        {
          body: [
            "Message us on WhatsApp{atWhatsapp} and we will arrange it. While the fair is on, you can also stop by stall 86 with the item. If the exchange needs a delivery, the buyer pays its cost, unless the item arrived faulty or is not the one you ordered.",
          ],
          id: "como-cambiar",
          title: "How to make an exchange",
        },
        {
          body: [
            "If you bought through the website or WhatsApp, you have 5 business days from receiving the order to withdraw from the purchase, without giving a reason. This right is set out in article 16 of Uruguay's Consumer Relations Law (Law No. 17,250). Let us know on WhatsApp within that period, return the item unused and we will refund what you paid through the same payment method.",
          ],
          id: "arrepentimiento",
          title: "If you change your mind about an online purchase",
        },
        {
          body: [
            "Tell us as soon as you notice. We will exchange it for an identical one and, if we have none left, refund your money. In these cases you pay no shipping. We respond in line with the warranty set out in Law No. 17,250.",
          ],
          id: "fallado",
          title: "If it arrived faulty or is not what you ordered",
        },
        {
          body: [
            "Normal wear from use, and damage from knocks or from using the item for something other than its purpose, are not faults.",
          ],
          id: "no-es-falla",
          title: "What is not a fault",
        },
      ],
    },
    shipping: {
      closing:
        "Questions about your delivery? Message us on WhatsApp{atWhatsapp}.",
      description:
        "How your {store} order reaches you: pickup at stall 86 of Feria del Prado, courier or PedidosYa delivery in Montevideo, and free delivery on orders over $ {amount}.",
      lead: "As soon as we confirm your order, we arrange delivery with you over WhatsApp. You can choose any of these three options.",
      sections: [
        {
          body: [
            "The easiest and fastest way. Find us at stall 86 of Feria Paseo del Prado (Av. Delmira Agustini, Montevideo), every day from 6 pm, December 5 to January 5.",
          ],
          id: "retiro",
          title: "Pick up at the stall, free",
        },
        {
          body: [
            "We deliver within Montevideo. The shipping cost depends on the area and is paid by the buyer: we tell you the cost over WhatsApp before confirming the order, so you know the total before you pay.",
          ],
          id: "envio",
          title: "We send it by courier or PedidosYa",
        },
        {
          body: [
            "If you are near the stall or your order is over $ {amount}, we bring it to you ourselves at no cost, within Montevideo.",
          ],
          id: "entrega-sin-costo",
          title: "We bring it to you, free",
        },
        {
          body: ["For now we deliver in Montevideo only."],
          id: "donde",
          title: "Where we deliver",
        },
        {
          body: [
            "We agree on the day and time with you, so someone is there to receive it. We never send an order without letting you know first.",
          ],
          id: "cuando",
          title: "When it arrives",
        },
        {
          body: [
            "Check that everything you ordered is there. If something is not right, message us and we will sort it out: see the {exchangesPage}.",
          ],
          id: "al-recibirlo",
          title: "When you receive it",
        },
      ],
    },
    terms: {
      description:
        "The conditions for buying at {store}: orders, prices, payment methods, shipping, exchanges, personal data and governing law.",
      lead: "These terms govern the use of this site and any purchase you make at {store}. By placing an order you accept them. If anything is unclear, message us before you buy. The Spanish version of these terms is the one that applies if the two differ.",
      sections: [
        {
          body: [
            "{store} is a business run by Lucas Regalado, based in Montevideo, Uruguay. You can reach us through this site, on WhatsApp{atWhatsapp} and on the {contactPage}.",
          ],
          id: "quienes-somos",
          title: "1. Who we are",
        },
        {
          body: [
            "You must be over 18 to buy. If you are under 18, you need permission from your mother, father or guardian.",
          ],
          id: "quien-puede-comprar",
          title: "2. Who can buy",
        },
        {
          body: [
            [
              "Prices are in Uruguayan pesos and are final.",
              "Photos show the actual items. Colors may vary slightly depending on your screen, and the gift box is chosen at random.",
              "Stock is limited. If an item sells out after you place your order, we will let you know and you can choose another one or cancel, at no cost.",
              "If a price was published with an obvious error, we will tell you before confirming the order and you can cancel it at no cost.",
            ],
          ],
          id: "articulos-y-precios",
          title: "3. Items and prices",
        },
        {
          body: [
            "You choose the items, add them to the cart and leave your name and mobile number. We receive your order and message you on WhatsApp to confirm that we have everything and to arrange payment and delivery. The purchase is final once we confirm the order. Until then you can cancel it at no cost.",
          ],
          id: "pedidos",
          title: "4. How an order works",
        },
        {
          body: [
            "Each promotion has its conditions on its own page. They apply while the promotion is published and stock lasts, and cannot be combined with other promotions unless stated otherwise.",
          ],
          id: "promociones",
          title: "5. Promotions",
        },
        {
          body: [
            "We accept cash, credit and debit cards, Mercado Pago and bank transfer. Card and Mercado Pago payments are processed by those platforms: we never see or store your card details.",
          ],
          id: "medios-de-pago",
          title: "6. Payment methods",
        },
        {
          body: [
            "We deliver in Montevideo: pickup at the stall, courier or PedidosYa delivery, or delivery by us. Details and costs are on the {shippingPage}.",
          ],
          id: "envios",
          title: "7. Shipping and delivery",
        },
        {
          body: [
            "You have {days} days to exchange your purchase. For online purchases you also have 5 business days to withdraw, and we answer for faulty items under Law No. 17,250. Details are on the {exchangesPage}.",
          ],
          id: "cambios",
          title: "8. Exchanges, returns and warranty",
        },
        {
          body: [
            [
              "We ask for your name and mobile number to take the order, and your address if you choose delivery.",
              "We use them only to manage your order, deliver it and answer your questions.",
              "We do not sell or share them, except with those who deliver the order or process the payment, and only as far as that requires.",
              "We measure visits to the site anonymously, without identifying you.",
              "You can ask us to see, correct, update or delete your data by messaging us on WhatsApp, as set out in Uruguay's Personal Data Protection Law (Law No. 18,331).",
            ],
          ],
          id: "datos-personales",
          title: "9. Your personal data",
        },
        {
          body: [
            "The brand, logo, photos and texts on this site belong to {store}. They may not be used for commercial purposes without our permission.",
          ],
          id: "contenido",
          title: "10. Site content",
        },
        {
          body: [
            "We work to keep the information correct and the site always available, but errors or outages can happen. If you see something wrong, let us know. Nothing in these terms limits the rights given to you by Law No. 17,250.",
          ],
          id: "uso-del-sitio",
          title: "11. Use of the site",
        },
        {
          body: [
            "We may update these terms. Each order is governed by the version published on the day it was placed.",
          ],
          id: "cambios-en-los-terminos",
          title: "12. Changes to these terms",
        },
        {
          body: [
            "These terms are governed by the laws of Uruguay. If you have a problem, message us first: we want to solve it. You can also consult or file a complaint with the Consumer Protection Area of Uruguay's Ministry of Economy and Finance (phone 0800 7005). Any dispute is settled before the competent courts of Uruguay.",
          ],
          id: "ley-aplicable",
          title: "13. Governing law and complaints",
        },
      ],
      updated: "Last updated: {date}",
    },
  },
};
