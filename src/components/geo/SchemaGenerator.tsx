"use client"

import React, { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { NeonButton } from "@/components/ui/neon-button"
import {
  generateArticleSchema,
  generateOrganizationSchema,
  generateFAQSchema,
  generateWebSiteSchema,
  generateHowToSchema,
} from "@/lib/geo"
import { Copy, Check, Code, Building, FileText, Globe, ListOrdered } from "lucide-react"

type SchemaType = "article" | "organization" | "faq" | "website" | "howto"

export function SchemaGenerator() {
  const [schemaType, setSchemaType] = useState<SchemaType>("article")
  const [copied, setCopied] = useState(false)
  const [generatedSchema, setGeneratedSchema] = useState<string>("")

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    url: "",
    authorName: "",
    publishedAt: "",
    keywords: "",
  })

  const [faqData, setFaqData] = useState([{ question: "", answer: "" }])
  const [howtoData, setHowtoData] = useState([{ name: "", text: "" }])

  const handleGenerate = () => {
    let schema: object

    switch (schemaType) {
      case "article":
        schema = generateArticleSchema({
          title: formData.title,
          description: formData.description,
          url: formData.url,
          publishedAt: formData.publishedAt,
          author: formData.authorName,
          keywords: formData.keywords.split(",").map((k) => k.trim()).filter(Boolean),
        }, {
          name: formData.authorName || "Your Brand",
          url: formData.url,
        })
        break

      case "organization":
        schema = generateOrganizationSchema({
          name: formData.title,
          url: formData.url,
          description: formData.description,
        })
        break

      case "faq":
        schema = generateFAQSchema(
          faqData.filter((f) => f.question && f.answer).map((f) => ({
            question: f.question,
            answer: f.answer,
          }))
        )
        break

      case "website":
        schema = generateWebSiteSchema({
          name: formData.title,
          url: formData.url,
          description: formData.description,
        })
        break

      case "howto":
        schema = generateHowToSchema(
          howtoData.filter((h) => h.name && h.text).map((h) => ({
            name: h.name,
            text: h.text,
          }))
        )
        break

      default:
        schema = {}
    }

    setGeneratedSchema(JSON.stringify(schema, null, 2))
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(generatedSchema)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const addFaqItem = () => {
    setFaqData([...faqData, { question: "", answer: "" }])
  }

  const updateFaqItem = (index: number, field: "question" | "answer", value: string) => {
    const updated = [...faqData]
    updated[index][field] = value
    setFaqData(updated)
  }

  const addHowtoStep = () => {
    setHowtoData([...howtoData, { name: "", text: "" }])
  }

  const updateHowtoStep = (index: number, field: "name" | "text", value: string) => {
    const updated = [...howtoData]
    updated[index][field] = value
    setHowtoData(updated)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Code className="w-5 h-5" />
          JSON-LD Schema 生成器
        </CardTitle>
        <CardDescription>生成结构化数据以提高 AI 搜索引擎可见性</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex flex-wrap gap-2">
          {[
            { type: "article", label: "Article", icon: FileText },
            { type: "organization", label: "Organization", icon: Building },
            { type: "faq", label: "FAQ", icon: ListOrdered },
            { type: "website", label: "WebSite", icon: Globe },
            { type: "howto", label: "HowTo", icon: ListOrdered },
          ].map(({ type, label, icon: Icon }) => (
            <Button
              key={type}
              variant={schemaType === type ? "default" : "outline"}
              size="sm"
              onClick={() => setSchemaType(type as SchemaType)}
              className="gap-2"
            >
              <Icon className="w-4 h-4" />
              {label}
            </Button>
          ))}
        </div>

        {(schemaType === "article" || schemaType === "organization" || schemaType === "website") && (
          <div className="grid gap-4">
            <div>
              <label className="text-sm font-medium mb-1 block">标题 *</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="输入标题"
                className="w-full px-3 py-2 border rounded-md bg-background"
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">描述</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="输入描述"
                className="w-full px-3 py-2 border rounded-md bg-background"
                rows={2}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">URL</label>
              <input
                type="url"
                value={formData.url}
                onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                placeholder="https://example.com"
                className="w-full px-3 py-2 border rounded-md bg-background"
              />
            </div>
            {schemaType === "article" && (
              <>
                <div>
                  <label className="text-sm font-medium mb-1 block">作者</label>
                  <input
                    type="text"
                    value={formData.authorName}
                    onChange={(e) => setFormData({ ...formData, authorName: e.target.value })}
                    placeholder="作者名称"
                    className="w-full px-3 py-2 border rounded-md bg-background"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">发布日期</label>
                  <input
                    type="date"
                    value={formData.publishedAt}
                    onChange={(e) => setFormData({ ...formData, publishedAt: e.target.value })}
                    className="w-full px-3 py-2 border rounded-md bg-background"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">关键词（逗号分隔）</label>
                  <input
                    type="text"
                    value={formData.keywords}
                    onChange={(e) => setFormData({ ...formData, keywords: e.target.value })}
                    placeholder="关键词1, 关键词2, 关键词3"
                    className="w-full px-3 py-2 border rounded-md bg-background"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {schemaType === "faq" && (
          <div className="space-y-4">
            {faqData.map((faq, index) => (
              <div key={index} className="p-4 border rounded-lg space-y-2">
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) => updateFaqItem(index, "question", e.target.value)}
                  placeholder="问题"
                  className="w-full px-3 py-2 border rounded-md bg-background"
                />
                <textarea
                  value={faq.answer}
                  onChange={(e) => updateFaqItem(index, "answer", e.target.value)}
                  placeholder="答案"
                  className="w-full px-3 py-2 border rounded-md bg-background"
                  rows={2}
                />
              </div>
            ))}
            <Button variant="outline" onClick={addFaqItem} className="w-full">
              + 添加问答
            </Button>
          </div>
        )}

        {schemaType === "howto" && (
          <div className="space-y-4">
            {howtoData.map((step, index) => (
              <div key={index} className="p-4 border rounded-lg space-y-2">
                <input
                  type="text"
                  value={step.name}
                  onChange={(e) => updateHowtoStep(index, "name", e.target.value)}
                  placeholder={`步骤 ${index + 1} 名称`}
                  className="w-full px-3 py-2 border rounded-md bg-background"
                />
                <textarea
                  value={step.text}
                  onChange={(e) => updateHowtoStep(index, "text", e.target.value)}
                  placeholder="步骤描述"
                  className="w-full px-3 py-2 border rounded-md bg-background"
                  rows={2}
                />
              </div>
            ))}
            <Button variant="outline" onClick={addHowtoStep} className="w-full">
              + 添加步骤
            </Button>
          </div>
        )}

        <NeonButton color="blue" onClick={handleGenerate} className="w-full">
          生成 Schema
        </NeonButton>

        {generatedSchema && (
          <div className="relative">
            <pre className="p-4 bg-gray-900 text-gray-100 rounded-lg overflow-x-auto text-sm">
              {generatedSchema}
            </pre>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleCopy}
              className="absolute top-2 right-2"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
