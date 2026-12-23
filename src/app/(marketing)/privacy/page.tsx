import React from 'react'

export default function PrivacyPolicyPage() {
    return (
        <div className="container mx-auto px-4 py-24 max-w-4xl text-zinc-300">
            <h1 className="text-4xl font-bold mb-8 text-white">隐私政策</h1>

            <div className="space-y-8">
                <section>
                    <p className="mb-4">
                        欢迎您使用 StartNoow（以下简称“我们”）。我们非常重视您的隐私保护。本隐私政策旨在向您说明我们如何收集、使用、存储和保护您的个人信息。
                        请您在使用我们的产品或服务前，仔细阅读并了解本隐私政策。
                    </p>
                    <p className="text-sm text-zinc-400">更新日期：2026年2月3日</p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">1. 我们如何收集和使用您的信息</h2>
                    <p className="mb-2">为了向您提供服务，我们需要收集和使用您的以下信息：</p>
                    <div className="pl-5 space-y-2">
                        <h3 className="font-medium text-white">1.1 账号注册信息</h3>
                        <p>当您注册账号时，我们需要收集您的电子邮箱地址、用户名和密码。这些信息用于建立您的账户并验证您的身份。</p>

                        <h3 className="font-medium text-white">1.2 服务使用数据</h3>
                        <p>在您使用我们的周计划、项目管理、AI 助手等功能时，我们会收集您输入的数据、创建的任务、项目详情以及与 AI 的对话记录。这些数据用于为您提供个性化的服务体验。</p>

                        <h3 className="font-medium text-white">1.3 设备和日志信息</h3>
                        <p>为了保障服务安全和优化体验，我们会自动收集您的设备型号、操作系统版本、IP地址、浏览器类型以及访问日志等信息。</p>
                    </div>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">2. 我们如何存储和保护您的信息</h2>
                    <p className="mb-2">
                        我们采用业界标准的安全技术和程序来保护您的个人信息，防止未经授权的访问、使用或泄露。
                        您的数据存储在安全的服务器上，并使用加密技术进行传输和存储。
                    </p>
                    <p>
                        我们会按照法律法规的规定，将中国大陆地区用户的数据存储在中国境内。除非法律法规另有规定，我们通常仅在为您提供服务所必需的时间内保留您的个人信息。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">3. 我们如何共享、转让、公开披露您的信息</h2>
                    <p>
                        通常情况下，我们不会与任何第三方共享您的个人信息，除非获得您的明确同意，或基于法律法规、诉讼争议解决的需要。
                        如果涉及到业务重组、合并或出售，您的信息可能会作为资产的一部分进行转移，我们将确保受让方继续受本隐私政策的约束。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">4. 您的权利</h2>
                    <p className="mb-2">根据相关法律法规，您拥有以下权利：</p>
                    <ul className="list-disc list-inside space-y-1 ml-2">
                        <li>查阅、复制、更正您的个人信息；</li>
                        <li>请求删除您的个人信息；</li>
                        <li>撤回您的授权同意；</li>
                        <li>注销您的账户。</li>
                    </ul>
                    <p className="mt-2">您可以通过产品内的设置选项或联系我们的客服（support@startnoow.net）来行使上述权利。</p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">5. Cookie 和同类技术的使用</h2>
                    <p>
                        我们使用 Cookie 和同类技术来提供、保护和改进我们的服务，例如保持您的登录状态、保存您的偏好设置等。
                        您可以通过浏览器设置拒绝 Cookie，但这可能会影响您使用我们的部分服务。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">6. 政策更新</h2>
                    <p>
                        我们可能会适时对本隐私政策进行修订。当条款发生变更时，我们会在您登录或版本更新时向您展示变更后的隐私政策。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">7. 联系我们</h2>
                    <p>
                        如您对本隐私政策有任何疑问、意见或建议，请通过以下方式联系我们：
                        <br />
                        邮箱：support@startnoow.net
                    </p>
                </section>
            </div>
        </div>
    )
}
