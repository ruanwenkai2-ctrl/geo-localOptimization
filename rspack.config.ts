import { defineConfig } from "@rspack/cli";
import { rspack } from "@rspack/core";
import * as RefreshPlugin from "@rspack/plugin-react-refresh";

const isDev = process.env.NODE_ENV === "development";

// Target browsers, see: https://github.com/browserslist/browserslist
const targets = ["chrome >= 87", "edge >= 88", "firefox >= 78", "safari >= 14"];

export default defineConfig({
	context: __dirname,
	entry: {
		main: "./src/main.tsx"
	},
		resolve: {
		extensions: ["...", ".ts", ".tsx", ".jsx", ".css"],
		alias: {
			"@": require("path").resolve(__dirname, "src")
		}
	},
	module: {
		rules: [
			{
				test: /\.svg$/,
				type: "asset"
			},
			{
				test: /\.(jsx?|tsx?)$/,
				use: [
					{
						loader: "builtin:swc-loader",
						options: {
							jsc: {
								parser: {
									syntax: "typescript",
									tsx: true
								},
								transform: {
									react: {
										runtime: "automatic",
										development: isDev,
										refresh: isDev
									}
								}
							},
							env: { targets }
						}
					}
				]
			},
			{
				test: /\.less$/,
				use: [
					'style-loader',
					'css-loader',
					'less-loader'
				]
			},
			{
				test: /\.css$/,
				use: [
					'style-loader',
					'css-loader',
					{
						loader: 'postcss-loader',
						options: {
							postcssOptions: {
								plugins: [
									'tailwindcss',
									'autoprefixer'
								]
							}
						}
					}
				]
			}
		]
	},
	plugins: [
		new rspack.HtmlRspackPlugin({
			template: "./index.html"
		}),
		isDev ? new RefreshPlugin() : null
	].filter(Boolean),
	optimization: {
		minimizer: [
			new rspack.SwcJsMinimizerRspackPlugin(),
			new rspack.LightningCssMinimizerRspackPlugin({
				minimizerOptions: { targets }
			})
		]
	},
	experiments: {
		css: false
	},
	devServer: {
		// 只把非 /api 的请求 fallback 到 index.html;/api/* 走 proxy 转到后端
		// 若不这样区分,浏览器请求 /api/health 时会被 SPA fallback 吞掉,拿到 index.html
		historyApiFallback: {
			rewrites: [
				{ from: /^\/api\//, to: (ctx: { parsedUrl: { pathname: string | null } }) => ctx.parsedUrl.pathname || "/" }
			]
		},
		proxy: [
			{
				context: ["/api"],
				target: "http://127.0.0.1:4000",
				changeOrigin: true,
				secure: false,
			},
		],
	},
});
