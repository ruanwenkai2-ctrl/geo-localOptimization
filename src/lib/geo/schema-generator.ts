export interface ArticleContent {
  title: string
  description: string
  url?: string
  publishedAt?: string
  modifiedAt?: string
  author?: string
  keywords?: string[]
  images?: string[]
}

export interface OrganizationSchema {
  name: string
  url: string
  logo?: string
  description?: string
  sameAs?: string[]
}

export interface FAQItem {
  question: string
  answer: string
}

export function generateArticleSchema(content: ArticleContent, org?: OrganizationSchema): object {
  const schema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Article",
    "headline": content.title,
    "description": content.description,
  }

  if (org) {
    schema["author"] = {
      "@type": "Organization",
      "name": org.name,
      "url": org.url,
    }
  }

  if (content.publishedAt) {
    schema["datePublished"] = content.publishedAt
  }

  if (content.modifiedAt) {
    schema["dateModified"] = content.modifiedAt
  }

  if (content.keywords && content.keywords.length > 0) {
    schema["keywords"] = content.keywords.join(", ")
  }

  if (content.images && content.images.length > 0) {
    schema["image"] = content.images[0]
  }

  return schema
}

export function generateOrganizationSchema(org: OrganizationSchema): object {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "name": org.name,
    "url": org.url,
    "logo": org.logo,
    "description": org.description,
    "sameAs": org.sameAs || [],
  }
}

export function generateFAQSchema(faqs: FAQItem[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": faqs.map((faq) => ({
      "@type": "Question",
      "name": faq.question,
      "acceptedAnswer": {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  }
}

export function generateBreadcrumbSchema(items: { name: string; url: string }[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": items.map((item, index) => ({
      "@type": "ListItem",
      "position": index + 1,
      "name": item.name,
      "item": item.url,
    })),
  }
}

export function generateHowToSchema(steps: { name: string; text: string }[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    "step": steps.map((step, index) => ({
      "@type": "HowToStep",
      "position": index + 1,
      "name": step.name,
      "text": step.text,
    })),
  }
}

export function generateWebSiteSchema(org: OrganizationSchema): object {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "name": org.name,
    "url": org.url,
    "publisher": {
      "@type": "Organization",
      "name": org.name,
    },
    "potentialAction": {
      "@type": "SearchAction",
      "target": {
        "@type": "EntryPoint",
        "urlTemplate": `${org.url}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  }
}

export function generateWebPageSchema(content: ArticleContent): object {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "headline": content.title,
    "description": content.description,
    "url": content.url,
    "datePublished": content.publishedAt,
  }
}

export function generateSpeakableSchema(selectors: string[]): object {
  return {
    "@context": "https://schema.org",
    "@type": "SpeakableSpecification",
    "cssSelector": selectors,
  }
}

export function generateMultipleSchemas(schemas: object[]): string {
  return JSON.stringify(schemas, null, 2)
}
