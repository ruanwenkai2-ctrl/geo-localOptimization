import React from "react"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { NeonButton } from "@/components/ui/neon-button"
import { DisplayCards } from "@/components/ui/display-cards"
import { Heart, MessageCircle, Share2, MoreHorizontal, Zap, Sparkles, TrendingUp, Star } from "lucide-react"

const ComponentsDemo = () => {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 p-8">
      <div className="max-w-4xl mx-auto space-y-12">
        
        <section>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">21st.dev Components Demo</h1>
          <p className="text-gray-600 mb-8">展示从 21st.dev 安装的 shadcn/ui 组件</p>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">Button 组件</h2>
          <Card>
            <CardContent className="pt-6 flex flex-wrap gap-4">
              <Button variant="default">Default</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="link">Link</Button>
            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">Button Sizes</h2>
          <Card>
            <CardContent className="pt-6 flex items-center gap-4">
              <Button size="sm">Small</Button>
              <Button size="default">Default</Button>
              <Button size="lg">Large</Button>
              <Button size="icon">
                <Heart className="h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">Neon Button (21st.dev)</h2>
          <Card>
            <CardHeader>
              <CardTitle>霓虹按钮</CardTitle>
              <CardDescription>带有发光效果和微闪效果的按钮 - 21st.dev Neon Button</CardDescription>
            </CardHeader>
            <CardContent className="space-y-8">
              
              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-4">Neon Colors</h3>
                <div className="flex flex-wrap gap-4">
                  <NeonButton color="blue">
                    <Zap className="w-4 h-4 mr-2" />
                    Get Started
                  </NeonButton>
                  <NeonButton color="pink">Explore</NeonButton>
                  <NeonButton color="green">Launch</NeonButton>
                  <NeonButton color="purple">Discover</NeonButton>
                  <NeonButton color="orange">Connect</NeonButton>
                  <NeonButton color="red">Danger</NeonButton>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-4">Dark Background</h3>
                <div className="bg-gray-900 p-8 rounded-xl flex flex-wrap gap-4 justify-center">
                  <NeonButton color="blue">Blue Neon</NeonButton>
                  <NeonButton color="pink">Pink Neon</NeonButton>
                  <NeonButton color="green">Green Neon</NeonButton>
                  <NeonButton color="purple">Purple Neon</NeonButton>
                  <NeonButton color="orange">Orange Neon</NeonButton>
                  <NeonButton color="red">Red Neon</NeonButton>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-medium text-gray-500 mb-4">Interactive Demo</h3>
                <div className="flex gap-4">
                  <NeonButton color="blue" onClick={() => alert("Clicked!")}>
                    Click Me
                  </NeonButton>
                  <NeonButton color="pink" disabled>
                    Disabled
                  </NeonButton>
                </div>
              </div>

            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">Display Cards (21st.dev)</h2>
          <Card>
            <CardHeader>
              <CardTitle>堆叠卡片</CardTitle>
              <CardDescription>带有悬停动画和灰度效果的堆叠卡片布局 - 21st.dev Display Cards</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex min-h-[400px] w-full items-center justify-center">
                <div className="w-full max-w-3xl">
                  <DisplayCards 
                    cards={[
                      {
                        icon: <Sparkles className="size-4 text-blue-300" />,
                        title: "Featured",
                        description: "Discover amazing content",
                        date: "Just now",
                        iconClassName: "text-blue-500",
                        titleClassName: "text-blue-500",
                        className:
                          "[grid-area:stack] hover:-translate-y-10 before:absolute before:w-[100%] before:outline-1 before:rounded-xl before:outline-border before:h-[100%] before:content-[''] before:bg-blend-overlay before:bg-background/50 grayscale-[100%] hover:before:opacity-0 before:transition-opacity before:duration-700 hover:grayscale-0 before:left-0 before:top-0",
                      },
                      {
                        icon: <TrendingUp className="size-4 text-blue-300" />,
                        title: "Popular",
                        description: "Trending this week",
                        date: "2 days ago",
                        iconClassName: "text-blue-500",
                        titleClassName: "text-blue-500",
                        className:
                          "[grid-area:stack] translate-x-12 translate-y-10 hover:-translate-y-1 before:absolute before:w-[100%] before:outline-1 before:rounded-xl before:outline-border before:h-[100%] before:content-[''] before:bg-blend-overlay before:bg-background/50 grayscale-[100%] hover:before:opacity-0 before:transition-opacity before:duration-700 hover:grayscale-0 before:left-0 before:top-0",
                      },
                      {
                        icon: <Star className="size-4 text-blue-300" />,
                        title: "New",
                        description: "Latest updates and features",
                        date: "Today",
                        iconClassName: "text-blue-500",
                        titleClassName: "text-blue-500",
                        className:
                          "[grid-area:stack] translate-x-24 translate-y-20 hover:translate-y-10",
                      },
                    ]} 
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">Card 组件</h2>
          <div className="grid md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>卡片标题</CardTitle>
                <CardDescription>这是一个卡片描述文字</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-gray-600">
                  卡片内容区域，可以放置任何内容。这里展示了一些示例文本。
                </p>
              </CardContent>
              <CardFooter>
                <Button>确认</Button>
              </CardFooter>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>功能卡片</CardTitle>
                <CardDescription>带有图标和操作按钮</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 rounded-lg">
                    <Heart className="h-5 w-5 text-blue-600" />
                  </div>
                  <span className="font-medium">收藏</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-green-100 rounded-lg">
                    <MessageCircle className="h-5 w-5 text-green-600" />
                  </div>
                  <span className="font-medium">评论</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-purple-100 rounded-lg">
                    <Share2 className="h-5 w-5 text-purple-600" />
                  </div>
                  <span className="font-medium">分享</span>
                </div>
              </CardContent>
              <CardFooter>
                <Button variant="outline" className="w-full">查看更多</Button>
              </CardFooter>
            </Card>
          </div>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">Avatar 组件</h2>
          <Card>
            <CardContent className="pt-6">
              <div className="flex flex-wrap items-center gap-8">
                <div className="flex items-center gap-4">
                  <Avatar>
                    <AvatarImage src="https://github.com/shadcn.png" alt="@shadcn" />
                    <AvatarFallback>CN</AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-gray-500">默认</span>
                </div>

                <div className="flex items-center gap-4">
                  <Avatar className="h-16 w-16">
                    <AvatarImage src="https://github.com/react.png" alt="@react" />
                    <AvatarFallback className="text-xl">RE</AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-gray-500">大尺寸</span>
                </div>

                <div className="flex items-center gap-4">
                  <Avatar>
                    <AvatarFallback className="bg-gradient-to-br from-pink-500 to-orange-400 text-white">
                      user
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-sm text-gray-500">仅回退</span>
                </div>

                <div className="flex items-center gap-2">
                  <Avatar className="border-2 border-white -ml-2">
                    <AvatarImage src="https://github.com/vercel.png" />
                    <AvatarFallback>VE</AvatarFallback>
                  </Avatar>
                  <Avatar className="border-2 border-white -ml-2">
                    <AvatarImage src="https://github.com/nextjs.png" />
                    <AvatarFallback>Nx</AvatarFallback>
                  </Avatar>
                  <Avatar className="border-2 border-white -ml-2">
                    <AvatarFallback className="bg-gray-200">+3</AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </CardContent>
          </Card>
        </section>

        <section>
          <h2 className="text-2xl font-semibold text-gray-800 mb-6">综合示例</h2>
          <Card className="max-w-md">
            <CardHeader className="flex flex-row items-center gap-4">
              <Avatar>
                <AvatarImage src="https://github.com/ghost.png" alt="@ghost" />
                <AvatarFallback>GT</AvatarFallback>
              </Avatar>
              <div>
                <CardTitle className="text-lg">Ghost User</CardTitle>
                <CardDescription>@ghost_user · 2小时前</CardDescription>
              </div>
              <Button variant="ghost" size="icon" className="ml-auto">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              <p className="text-gray-700 mb-4">
                这是来自 21st.dev 组件库的综合示例！✨ 
                使用 React + Tailwind CSS + Radix UI 构建的现代化 UI 组件。
              </p>
              <div className="rounded-lg bg-gray-100 p-4">
                <img 
                  src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400&h=200&fit=crop" 
                  alt="示例图片"
                  className="w-full rounded-md object-cover"
                />
              </div>
            </CardContent>
            <CardFooter className="flex gap-4">
              <Button variant="ghost" className="gap-2">
                <Heart className="h-4 w-4" />
                <span>42</span>
              </Button>
              <Button variant="ghost" className="gap-2">
                <MessageCircle className="h-4 w-4" />
                <span>12</span>
              </Button>
              <Button variant="ghost" className="gap-2">
                <Share2 className="h-4 w-4" />
                <span>分享</span>
              </Button>
            </CardFooter>
          </Card>
        </section>

      </div>
    </div>
  )
}

export default ComponentsDemo
