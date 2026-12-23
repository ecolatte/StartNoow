"use client"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"

export function UserAgreementModal({ children }: { children: React.ReactNode }) {
    return (
        <Dialog>
            <DialogTrigger asChild>
                {children}
            </DialogTrigger>
            <DialogContent className="max-w-2xl h-[80vh] flex flex-col">
                <DialogHeader>
                    <DialogTitle>StartNoow 用户协议</DialogTitle>
                    <DialogDescription>
                        版本日期：2026年2月3日
                    </DialogDescription>
                </DialogHeader>
                <ScrollArea className="flex-1 pr-4 mt-4">
                    <div className="space-y-4 text-sm text-zinc-600">
                        <p>欢迎使用 StartNoow（以下简称“本服务”）。本协议是您与 StartNoow（以下简称“我们”）之间关于您使用本服务的法律协议。<strong>请您务必认真阅读、充分理解各条款内容，特别是免除或者限制责任的条款、法律适用和争议解决条款。</strong></p>

                        <h3 className="font-semibold text-zinc-900">1. 协议的接受</h3>
                        <p>当您访问、注册或使用本服务时，即表示您已阅读并同意本协议的所有条款。如果您不同意本协议的任何内容，请立即停止使用本服务。</p>

                        <h3 className="font-semibold text-zinc-900">2. 账号注册与安全</h3>
                        <ul className="list-disc pl-5 space-y-1">
                            <li><strong>账号注册</strong>：您可能需要注册一个账号才能使用本服务的部分功能。您承诺注册时提供的信息真实、准确、完整。</li>
                            <li><strong>账号安全</strong>：您有责任妥善保管您的账号和密码，并对您账号下的所有活动负责。如发现账号被盗用，请立即通知我们。</li>
                            <li><strong>实名认证</strong>：根据中国法律法规，您在使用特定功能时可能需要完成实名认证。</li>
                        </ul>

                        <h3 className="font-semibold text-zinc-900">3. 用户行为规范</h3>
                        <p>您在使用本服务时，必须遵守中华人民共和国相关法律法规，不得利用本服务制作、复制、发布、传播以下内容：</p>
                        <ul className="list-disc pl-5 space-y-1">
                            <li>反对宪法所确定的基本原则的；</li>
                            <li>危害国家安全，泄露国家秘密，颠覆国家政权，破坏国家统一的；</li>
                            <li>损害国家荣誉和利益的；</li>
                            <li>煽动民族仇恨、民族歧视，破坏民族团结的；</li>
                            <li>破坏国家宗教政策，宣扬邪教和封建迷信的；</li>
                            <li>散布谣言，扰乱社会秩序，破坏社会稳定的；</li>
                            <li>散布淫秽、色情、赌博、暴力、凶杀、恐怖或者教唆犯罪的；</li>
                            <li>侮辱或者诽谤他人，侵害他人合法权益的；</li>
                            <li>含有法律、行政法规禁止的其他内容的。</li>
                        </ul>
                        <p className="mt-2">我们有权对违反上述规定的行为采取包括但不限于删除内容、暂停或终止账号服务的措施，并保留向有关部门报告的权利。</p>

                        <h3 className="font-semibold text-zinc-900">4. 知识产权声明</h3>
                        <p>4.1 本服务包含的所有内容（包括但不限于文字、图片、音频、视频、软件代码、界面设计、数据等）的知识产权均归我们或相关权利人所有。</p>
                        <p>4.2 未经我们书面许可，您不得以任何方式（包括但不限于复制、改编、传播、反向工程）使用本服务的任何部分。</p>
                        <p>4.3 您在使用本服务过程中产生的非个人隐私数据，我们拥有合法的使用权。</p>

                        <h3 className="font-semibold text-zinc-900">5. 个人信息保护</h3>
                        <p>我们要重视您的个人信息保护。我们将按照法律法规及《隐私政策》的规定收集、使用、存储和保护您的个人信息。请您仔细阅读我们的《隐私政策》。</p>

                        <h3 className="font-semibold text-zinc-900">6. 免责声明</h3>
                        <p>6.1 本服务按“现状”和“可获得”的状态提供。我们不保证服务不会中断，也不保证服务的及时性、安全性或准确性。</p>
                        <p>6.2 对于因不可抗力、网络攻击、系统故障、通讯线路故障等原因导致的服务中断或已保存数据的丢失，我们在法律允许的范围内免责。</p>
                        <p>6.3 您在使用本服务产生的任何后果，由您自行承担，我们不承担任何连带责任。</p>

                        <h3 className="font-semibold text-zinc-900">7. 协议的变更</h3>
                        <p>我们需要时有权修改本协议条款。修改后的协议一旦公布即有效替代原来的协议。您继续使用本服务即视为您接受修改后的协议。</p>

                        <h3 className="font-semibold text-zinc-900">8. 法律适用与争议解决</h3>
                        <p>8.1 本协议的签订、执行和解释及争议的解决均适用中华人民共和国法律。</p>
                        <p>8.2 如双方就本协议内容或其执行发生任何争议，双方应进行友好协商；协商不成时，任何一方均可向被告住所地有管辖权的人民法院提起诉讼。</p>

                        <h3 className="font-semibold text-zinc-900">9. 联系我们</h3>
                        <p>如果您对本协议有任何疑问或建议，请联系我们：support@startnoow.net</p>
                    </div>
                </ScrollArea>
            </DialogContent>
        </Dialog>
    )
}
