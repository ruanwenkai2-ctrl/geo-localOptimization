"use client"

import React, { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { NeonButton } from "@/components/ui/neon-button"
import { generateLLMSText, generateSimpleLLMS } from "@/lib/geo"
import { Copy, Check, FileText } from "lucide-react"

export function LLMSGenerator() {
  const [mode, setMode] = useState<"simple" | "advanced">("simple")
  const [generated, setGenerated] = useState("")
  const [copied, setCopied] = useState(false)

  const [brandInfo, setBrandInfo] = useState({
    name: "",
    description: "",
  })

  const [services, setServices] = useState([{ name: "", description: "" }])
  const [faqs, setFaqs] = useState([{ question: "", answer: "" }])

  const handleGenerate = () => {
    let result: string

    if (mode === "simple") {
      result = generateSimpleLLMS(
        brandInfo.name || "Your Brand",
        brandInfo.description || "Your brand description",
        services.filter((s) => s.name && s.description),
        faqs.filter((f) => f.question && f.answer)
      )
    } else {
      result = generateLLMSText({
        title: brandInfo.name || "Your Brand",
        description: brandInfo.description,
        url: "https://yourdomain.com",
        pages: [
          {
            title: brandInfo.name || "Home",
            description: brandInfo.description,
            sections: services
              .filter((s) => s.name && s.description)
              .map((s) => ({
                title: s.name,
                description: s.description,
              })),
          },
        ],
      })
    }

    setGenerated(result)
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(generated)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const addService = () => {
    setServices([...services, { name: "", description: "" }])
  }

  const updateService = (index: number, field: "name" | "description", value: string) => {
    const updated = [...services]
    updated[index][field] = value
    setServices(updated)
  }

  const addFaq = () => {
    setFaqs([...faqs, { question: "", answer: "" }])
  }

  const updateFaq = (index: number, field: "question" | "answer", value: string) => {
    const updated = [...faqs]
    updated[index][field] = value
    setFaqs(updated)
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileText className="w-5 h-5" />
          llms.txt 生成器
        </CardTitle>
        <CardDescription>生成 llms.txt 文件供 AI 爬虫读取</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex gap-2">
          <Button
            variant={mode === "simple" ? "default" : "outline"}
            size="sm"
            onClick={() => setMode("simple")}
          >
            简单模式
          </Button>
          <Button
            variant={mode === "advanced" ? "default" : "outline"}
            size="sm"
            onClick={() => setMode("advanced")}
          >
            高级模式
          </Button>
        </div>

        <div className="grid gap-4">
          <div>
            <label className="text-sm font-medium mb-1 block">品牌/网站名称 *</label>
            <input
              type="text"
              value={brandInfo.name}
              onChange={(e) => setBrandInfo({ ...brandInfo, name: e.target.value })}
              placeholder="Your Brand"
              className="w-full px-3 py-2 border rounded-md bg-background"
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-1 block">描述</label>
            <textarea
              value={brandInfo.description}
              onChange={(e) => setBrandInfo({ ...brandInfo, description: e.target.value })}
              placeholder="品牌描述"
              className="w-full px-3 py-2 border rounded-md bg-background"
              rows={2}
            />
          </div>
        </div>

        <div>
          <h4 className="font-medium mb-3">服务/产品</h4>
          <div className="space-y-2">
            {services.map((service, index) => (
              <div key={index} className="flex gap-2">
                <input
                  type="text"
                  value={service.name}
                  onChange={(e) => updateService(index, "name", e.target.value)}
                  placeholder="服务名称"
                  className="flex-1 px-3 py-2 border rounded-md bg-background"
                />
                <input
                  type="text"
                  value={service.description}
                  onChange={(e) => updateService(index, "description", e.target.value)}
                  placeholder="服务描述"
                  className="flex-1 px-3 py-2 border rounded-md bg-background"
                />
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addService}>
              + 添加服务
            </Button>
          </div>
        </div>

        <div>
          <h4 className="font-medium mb-3">FAQ</h4>
          <div className="space-y-2">
            {faqs.map((faq, index) => (
              <div key={index} className="flex gap-2">
                <input
                  type="text"
                  value={faq.question}
                  onChange={(e) => updateFaq(index, "question", e.target.value)}
                  placeholder="问题"
                  className="flex-1 px-3 py-2 border rounded-md bg-background"
                />
                <input
                  type="text"
                  value={faq.answer}
                  onChange={(e) => updateFaq(index, "answer", e.target.value)}
                  placeholder="答案"
                  className="flex-1 px-3 py-2 border rounded-md bg-background"
                />
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addFaq}>
              + 添加 FAQ
            </Button>
          </div>
        </div>

        <NeonButton color="purple" onClick={handleGenerate} className="w-full">
          生成 llms.txt
        </NeonButton>

        {generated && (
          <div className="relative">
            <pre className="p-4 bg-gray-900 text-gray-100 rounded-lg overflow-x-auto text-sm max-h-96">
              {generated}
            </pre>
            <Button variant="secondary" size="sm" onClick={handleCopy} className="absolute top-2 right-2">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
