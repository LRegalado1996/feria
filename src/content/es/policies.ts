/**
 * One of a policy page's sections: its heading and, in order, its
 * paragraphs (a string) and its bullet lists (an array).
 */
export interface PolicySectionCopy {
  body: (string | string[])[];
  /**
   * Its place in the page's address (`#retiro`), the same in every
   * language, like the page's own path.
   */
  id: string;
  title: string;
}

/** A policy page's words, under its title (`storefront.shell.policies`). */
export interface PolicyCopy {
  /** The page's last line, in a tile of its own. */
  closing?: string;
  /** The page's description for search engines and share cards. */
  description: string;
  lead: string;
  sections: PolicySectionCopy[];
  /** When the text last changed, under the title. */
  updated?: string;
}

/**
 * The words of the store's policy pages (FER-103): how an order reaches
 * the shopper, how to exchange it and the terms the store sells under.
 */
export interface PoliciesCopy {
  /**
   * The store's number after "WhatsApp", where a sentence names it
   * (`{atWhatsapp}`); a store with no number says the sentence without it.
   */
  atWhatsapp: string;
  /** The words that lead to another page, where a sentence names it. */
  links: {
    contactPage: string;
    exchangesPage: string;
    shippingPage: string;
  };
  pages: {
    exchanges: PolicyCopy;
    shipping: PolicyCopy;
    terms: PolicyCopy;
  };
}

/**
 * Written and approved by Lucas on 2026-12-04, and placed as he wrote
 * them: not reworded here. The one difference is the English amount, which
 * he wrote "$ 1,000" and the site writes "UYU 1,000", as its prices. What a sentence takes:
 *
 * - `{store}` and `{atWhatsapp}`: the store's name and its WhatsApp, from
 *   its settings, like the contact page.
 * - `{days}` and `{amount}`: the exchange window and the free delivery's
 *   amount, `EXCHANGE_WINDOW_DAYS` and `FREE_DELIVERY_OVER_AMOUNT`
 *   (`src/lib/policy/policy.ts`); the window is what the structured data
 *   states too. A change of either is made there, never typed here. The
 *   amount comes written as every price on the site, with its currency
 *   (`$ 1.000`, `UYU 1,000`): no sign is typed before it.
 * - `{exchangesPage}`, `{shippingPage}`, `{contactPage}`: a link to that
 *   page, its words under `links`.
 * - `{date}`: the day the terms last changed, `TERMS_UPDATED_ON`.
 *
 * Not in the dictionary (`./index.ts`) on purpose: the dictionary travels
 * to the browser with every page, and these are three pages' whole text.
 * The server reads them with `getPolicies()`.
 */
export const policies: PoliciesCopy = {
  atWhatsapp: " al {whatsapp}",
  links: {
    contactPage: "página de contacto",
    exchangesPage: "página de cambios y devoluciones",
    shippingPage: "página de envíos y entregas",
  },
  pages: {
    exchanges: {
      closing: "¿Dudas? Escribinos por WhatsApp{atWhatsapp}.",
      description:
        "Tenés {days} días para cambiar tu compra en {store}. También cómo arrepentirte de una compra por internet y qué hacemos si un artículo llega fallado.",
      lead: "Queremos que estés conforme con lo que compraste. Si no es lo que esperabas, tiene solución.",
      sections: [
        {
          body: [
            "Podés cambiar cualquier artículo dentro de los {days} días corridos desde que lo recibiste.",
            [
              "El artículo tiene que estar sin uso, en las mismas condiciones en que lo recibiste y con su caja o empaque.",
              "Decinos tu número de pedido.",
              "Lo cambiás por otro artículo o por un vale por el mismo valor, para usar en la tienda.",
              "Si el artículo que elegís vale más, pagás la diferencia. Si vale menos, te queda un vale por la diferencia.",
            ],
          ],
          id: "cambios",
          title: "Cambios: tenés {days} días",
        },
        {
          body: [
            "Escribinos por WhatsApp{atWhatsapp} y lo coordinamos. Mientras dure la feria también podés pasar por el puesto 86 con el artículo. Si el cambio necesita un envío, el costo es a cargo de quien compra, salvo que el artículo haya llegado fallado o no sea el que pediste.",
          ],
          id: "como-cambiar",
          title: "Cómo hacer un cambio",
        },
        {
          body: [
            "Si compraste por la web o por WhatsApp, tenés 5 días hábiles desde que recibís el pedido para arrepentirte, sin tener que explicar el motivo. Es un derecho que te da el artículo 16 de la Ley N.º 17.250 de Relaciones de Consumo. Avisanos por WhatsApp dentro de ese plazo, devolvé el artículo sin uso y te devolvemos lo que pagaste por el mismo medio de pago.",
          ],
          id: "arrepentimiento",
          title: "Si te arrepentís de una compra por internet",
        },
        {
          body: [
            "Avisanos apenas lo notes. Te lo cambiamos por uno igual y, si no tenemos otro, te devolvemos el dinero. En estos casos no pagás ningún envío. Respondemos de acuerdo con la garantía que establece la Ley N.º 17.250.",
          ],
          id: "fallado",
          title: "Si llegó fallado o no es lo que pediste",
        },
        {
          body: [
            "El desgaste normal por el uso y los daños por golpes o por un uso distinto al previsto no se consideran fallas.",
          ],
          id: "no-es-falla",
          title: "Qué no es una falla",
        },
      ],
    },
    shipping: {
      closing: "¿Dudas con tu envío? Escribinos por WhatsApp{atWhatsapp}.",
      description:
        "Cómo te llega tu pedido de {store}: retiro en el puesto 86 de la Feria del Prado, envío por cadete o PedidosYa en Montevideo, y entrega sin costo en compras de más de {amount}.",
      lead: "Apenas confirmamos tu pedido, coordinamos la entrega con vos por WhatsApp. Podés elegir cualquiera de estas tres formas.",
      sections: [
        {
          body: [
            "Es lo más fácil y rápido. Te esperamos en el puesto 86 de la Feria Paseo del Prado (Av. Delmira Agustini, Montevideo), todos los días desde las 18 h, del 5 de diciembre al 5 de enero.",
          ],
          id: "retiro",
          title: "Retirá en el puesto, sin costo",
        },
        {
          body: [
            "Enviamos dentro de Montevideo. El costo del envío depende de la zona y es a cargo de quien compra: te lo decimos por WhatsApp antes de confirmar el pedido, así sabés el total antes de pagar.",
          ],
          id: "envio",
          title: "Te lo mandamos por cadete o PedidosYa",
        },
        {
          body: [
            "Si estás cerca del puesto o tu compra supera los {amount}, te lo llevamos nosotros sin costo, dentro de Montevideo.",
          ],
          id: "entrega-sin-costo",
          title: "Te lo llevamos nosotros, sin costo",
        },
        {
          body: ["Por ahora entregamos solo en Montevideo."],
          id: "donde",
          title: "Dónde entregamos",
        },
        {
          body: [
            "Coordinamos el día y el horario con vos, para que haya alguien que lo reciba. No mandamos ningún pedido sin avisarte antes.",
          ],
          id: "cuando",
          title: "Cuándo llega",
        },
        {
          body: [
            "Revisá que esté todo lo que pediste. Si algo no está bien, escribinos y lo solucionamos: mirá la {exchangesPage}.",
          ],
          id: "al-recibirlo",
          title: "Cuando lo recibís",
        },
      ],
    },
    terms: {
      description:
        "Las condiciones para comprar en {store}: pedidos, precios, medios de pago, envíos, cambios, datos personales y ley aplicable.",
      lead: "Estos términos regulan el uso de este sitio y las compras que hagas en {store}. Al hacer un pedido los aceptás. Si algo no te queda claro, escribinos antes de comprar.",
      sections: [
        {
          body: [
            "{store} es un emprendimiento de Lucas Regalado, con domicilio en Montevideo, Uruguay. Nos encontrás en este sitio, por WhatsApp{atWhatsapp} y en la {contactPage}.",
          ],
          id: "quienes-somos",
          title: "1. Quiénes somos",
        },
        {
          body: [
            "Para comprar tenés que ser mayor de 18 años. Si sos menor, necesitás la autorización de tu madre, tu padre o tu tutor.",
          ],
          id: "quien-puede-comprar",
          title: "2. Quién puede comprar",
        },
        {
          body: [
            [
              "Los precios están en pesos uruguayos y son finales.",
              "Las fotos son de los artículos reales. El color puede variar apenas según tu pantalla, y la cajita de regalo se elige al azar.",
              "El stock es limitado. Si un artículo se agota después de que hiciste el pedido, te avisamos y elegís otro o cancelás, sin costo.",
              "Si un precio se publicó con un error evidente, te avisamos antes de confirmar el pedido y podés cancelarlo sin costo.",
            ],
          ],
          id: "articulos-y-precios",
          title: "3. Artículos y precios",
        },
        {
          body: [
            "Elegís los artículos, los agregás al carrito y dejás tu nombre y tu celular. Recibimos tu pedido y te escribimos por WhatsApp para confirmar que tenemos todo y coordinar el pago y la entrega. La compra queda cerrada cuando te confirmamos el pedido. Hasta ese momento podés cancelarlo sin costo.",
          ],
          id: "pedidos",
          title: "4. Cómo se hace un pedido",
        },
        {
          body: [
            "Cada promoción tiene sus condiciones en su página. Valen mientras la promoción esté publicada y haya stock, y no se suman a otras promociones, salvo que se diga lo contrario.",
          ],
          id: "promociones",
          title: "5. Promociones",
        },
        {
          body: [
            "Aceptamos efectivo, tarjetas de crédito y débito, Mercado Pago y transferencia bancaria. Los pagos con tarjeta y con Mercado Pago los procesan esas plataformas: nosotros no vemos ni guardamos los datos de tu tarjeta.",
          ],
          id: "medios-de-pago",
          title: "6. Medios de pago",
        },
        {
          body: [
            "Entregamos en Montevideo: retiro en el puesto, envío por cadete o PedidosYa, o entrega a nuestro cargo. El detalle y los costos están en la {shippingPage}.",
          ],
          id: "envios",
          title: "7. Envíos y entregas",
        },
        {
          body: [
            "Tenés {days} días para cambiar tu compra. En las compras por internet tenés además 5 días hábiles para arrepentirte, y respondemos por los artículos fallados según la Ley N.º 17.250. El detalle está en la {exchangesPage}.",
          ],
          id: "cambios",
          title: "8. Cambios, devoluciones y garantía",
        },
        {
          body: [
            [
              "Te pedimos tu nombre y tu celular para tomar el pedido, y la dirección si elegís envío.",
              "Los usamos solo para gestionar tu pedido, entregarlo y responder tus consultas.",
              "No los vendemos ni los compartimos, salvo con quienes hacen la entrega o procesan el pago, y solo lo necesario para eso.",
              "Medimos las visitas al sitio de forma anónima, sin identificarte.",
              "Podés pedirnos ver, corregir, actualizar o borrar tus datos escribiéndonos por WhatsApp, como establece la Ley N.º 18.331 de Protección de Datos Personales.",
            ],
          ],
          id: "datos-personales",
          title: "9. Tus datos personales",
        },
        {
          body: [
            "La marca, el logo, las fotos y los textos de este sitio son de {store}. No se pueden usar con fines comerciales sin nuestra autorización.",
          ],
          id: "contenido",
          title: "10. Contenido del sitio",
        },
        {
          body: [
            "Trabajamos para que la información sea correcta y el sitio esté siempre disponible, pero puede haber errores o cortes. Si ves algo mal, avisanos. Nada de lo que dicen estos términos limita los derechos que te da la Ley N.º 17.250.",
          ],
          id: "uso-del-sitio",
          title: "11. Uso del sitio",
        },
        {
          body: [
            "Podemos actualizar estos términos. A cada pedido se le aplica la versión publicada el día en que se hizo.",
          ],
          id: "cambios-en-los-terminos",
          title: "12. Cambios en estos términos",
        },
        {
          body: [
            "Estos términos se rigen por las leyes de la República Oriental del Uruguay. Si tenés un problema, escribinos primero: queremos resolverlo. También podés consultar o reclamar ante el Área Defensa del Consumidor del Ministerio de Economía y Finanzas (teléfono 0800 7005). Cualquier diferencia se resuelve ante los tribunales competentes de Uruguay.",
          ],
          id: "ley-aplicable",
          title: "13. Ley aplicable y reclamos",
        },
      ],
      updated: "Última actualización: {date}",
    },
  },
};
