import React from 'react'

export default function TermsPage() {
    return (
        <div className="container mx-auto px-4 py-24 max-w-4xl text-zinc-300">
            <h1 className="text-4xl font-bold mb-8 text-white">用户协议</h1>

            <div className="space-y-8">
                <section>
                    <p className="mb-4">
                        欢迎您使用 StartNoow（以下简称“本服务”）。请您仔细阅读以下条款，如果您对本协议的任何条款表示异议，您不仅仅是无法使用本服务。
                    </p>
                    <p className="text-sm text-zinc-400">更新日期：2026年2月3日</p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">1. 服务内容</h2>
                    <p>
                        StartNoow 是一款智能化的项目管理和效率工具。我们致力于为您提供高效、便捷的工作体验。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">2. 用户规则</h2>
                    <p>
                        您在使用本服务时，必须遵守中华人民共和国相关法律法规。您不得利用本服务从事违法违规行为，包括但不限于传播违法信息、侵犯他人权益等。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">3. 知识产权</h2>
                    <p>
                        StartNoow 的所有内容（包括但不限于文字、图片、音频、视频、软件等）的知识产权均归我们所有。未经授权，任何人不得擅自使用。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">4. 免责声明</h2>
                    <p>
                        在法律允许的范围内，我们不对因第三方原因、不可抗力等因素导致的服务中断或损失承担责任。
                    </p>
                </section>

                <section>
                    <h2 className="text-2xl font-semibold mb-4 text-white">5. 协议修改</h2>
                    <p>
                        我们可以根据需要修订本协议。修订后的协议一旦公布即生效。
                    </p>
                </section>
            </div>
        </div>
    )
}
