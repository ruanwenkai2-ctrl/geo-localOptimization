export interface LLMSItem {
  title: string
  url: string
  description?: string
  content?: string
}

export interface LLMSPage {
  title: string
  url: string
  description?: string
  sections?: LLMSItem[]
}

export interface LLMSConfig {
  title: string
  description?: string
  url: string
  pages?: LLMSPage[]
}

export function generateLLMSText(config: LLMSConfig): string {
  let output = `# ${config.title}\n\n`

  if (config.description) {
    output += `${config.description}\n\n`
  }

  output += `---\n\n`

  if (config.pages && config.pages.length > 0) {
    for (const page of config.pages) {
      output += `## ${page.title}\n\n`

      if (page.description) {
        output += `${page.description}\n\n`
      }

      if (page.sections && page.sections.length > 0) {
        for (const section of page.sections) {
          output += `### ${section.title}\n\n`
          output += `${section.description || ""}\n\n`

          if (section.content) {
            output += `${section.content}\n\n`
          }
        }
      }
    }
  }

  return output
}

export function generateSimpleLLMS(
  brandName: string,
  brandDescription: string,
  services: { name: string; description: string }[],
  faqs: { question: string; answer: string }[]
): string {
  let output = `# ${brandName}\n\n`
  output += `${brandDescription}\n\n`
  output += `---\n\n`

  if (services.length > 0) {
    output += `## Services\n\n`
    for (const service of services) {
      output += `- ${service.name}: ${service.description}\n`
    }
    output += `\n`
  }

  if (faqs.length > 0) {
    output += `## FAQ\n\n`
    for (const faq of faqs) {
      output += `Q: ${faq.question}\n`
      output += `A: ${faq.answer}\n\n`
    }
  }

  return output
}

export function generateLLMSRobots(): string {
  return `User-agent: GPTBot
User-agent: ChatGPT-User
User-agent: Google-Extended
User-agent: BingBot
User-agent: BingPreview
Allow: /

Sitemap: https://yourdomain.com/sitemap.xml
Sitemap: https://yourdomain.com/llms.txt`
}
