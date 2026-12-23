"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { useState, useRef, useEffect, type FormEvent } from "react";
import { useLanguage } from "@/components/marketing/language-provider";
import { sendEmailCodeForLogin, registerWithEmailSimple } from "@/app/actions/auth";
import { getSession, signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { FullPageLoader } from "@/components/ui/full-page-loader";
import { UserAgreementModal } from "@/components/user-agreement-modal";
import { cn } from "@/lib/utils";

const inputClassName =
    "h-12 appearance-none rounded-xl border border-zinc-200 bg-white px-4 text-lg text-zinc-900 caret-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:ring-0 dark:!border-white/8 dark:!bg-[#17191c]/75 dark:!text-zinc-50 dark:caret-zinc-50 dark:[color-scheme:dark] dark:placeholder:text-zinc-500 dark:focus:!border-ring dark:[-webkit-text-fill-color:#fafafa] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.02)]";

const primaryButtonClassName =
    "h-12 w-full rounded-xl !bg-zinc-900 text-base font-medium !text-white hover:!bg-zinc-800 dark:!border dark:!border-primary/12 dark:!bg-primary/14 dark:!text-primary dark:hover:!bg-primary/18";

const disabledButtonClassName =
    "h-12 w-full rounded-xl border text-base font-medium border-zinc-200 bg-zinc-100 text-zinc-400 hover:bg-zinc-100 dark:border-white/6 dark:bg-white/6 dark:text-zinc-500 dark:hover:bg-white/6";

const errorClassName =
    "rounded-lg border border-red-100 bg-red-50 p-3 text-sm text-red-600 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200";

const agreementLinkClassName =
    "mx-1 text-zinc-600 underline underline-offset-2 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-primary";

export default function LoginPage() {
    const { t, language } = useLanguage();
    const router = useRouter();

    const authFormOverrides = (
        <style jsx global>{`
            .dark [data-auth-login] input[data-slot="input"] {
                background-color: rgba(23, 25, 28, 0.76) !important;
                border-color: rgba(255, 255, 255, 0.08) !important;
                color: rgb(250 250 250) !important;
                caret-color: rgb(250 250 250) !important;
                -webkit-text-fill-color: rgb(250 250 250) !important;
            }

            .dark [data-auth-login] input[data-slot="input"]::placeholder {
                color: rgb(113 113 122) !important;
                -webkit-text-fill-color: rgb(113 113 122) !important;
            }

            .dark [data-auth-login] input[data-slot="input"]:-webkit-autofill,
            .dark [data-auth-login] input[data-slot="input"]:-webkit-autofill:hover,
            .dark [data-auth-login] input[data-slot="input"]:-webkit-autofill:focus,
            .dark [data-auth-login] input[data-slot="input"]:-webkit-autofill:active {
                -webkit-box-shadow: 0 0 0 1000px rgba(23, 25, 28, 0.76) inset !important;
                box-shadow: 0 0 0 1000px rgba(23, 25, 28, 0.76) inset !important;
                border-color: rgba(255, 255, 255, 0.08) !important;
                -webkit-text-fill-color: rgb(250 250 250) !important;
                caret-color: rgb(250 250 250) !important;
            }
        `}</style>
    );

    // Step: "credentials" | "verification"
    const [step, setStep] = useState<"credentials" | "verification">("credentials");

    // Form state
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [verificationCode, setVerificationCode] = useState("");

    // UI state
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [isEntering, setIsEntering] = useState(false);

    const canSubmit = email.trim().length > 0 && password.trim().length > 0;
    const canVerify = verificationCode.trim().length > 0;

    // Ref for verification code input auto-focus
    const codeInputRef = useRef<HTMLInputElement>(null);

    // Auto-focus verification code input when step changes to verification
    useEffect(() => {
        if (step === "verification" && codeInputRef.current) {
            codeInputRef.current.focus();
        }
    }, [step]);

    const getErrorMessage = (error: string) => {
        const errors = t.auth.errors as {
            configuration: string;
            accessDenied: string;
            verification: string;
            credentialsSignin: string;
            default: string;
        };
        switch (error) {
            case "Configuration":
                return errors.configuration;
            case "AccessDenied":
                return errors.accessDenied;
            case "Verification":
                return errors.verification;
            case "CredentialsSignin":
                return errors.credentialsSignin;
            case "Default":
                return errors.default;
            default:
                return errors.default;
        }
    };

    // Handle login/register button click
    const handleSubmit = async (e?: FormEvent) => {
        if (e) e.preventDefault();
        setLoading(true);
        setError("");

        if (!email || !password) {
            setError(t.auth.enterEmailAndPassword);
            setLoading(false);
            return;
        }

        let shouldKeepLoading = false;

        try {
            // Try to sign in first
            const result = await signIn("credentials", {
                email,
                password,
                redirect: false,
            });

            // IMPORTANT: Check error FIRST, because NextAuth v5 may return ok:true with error
            if (result?.error) {
                // Login failed - could be wrong password OR user doesn't exist
                // Try to send verification code for new user registration
                const sendResult = await sendEmailCodeForLogin(email);
                if (sendResult.success) {
                    // User doesn't exist, verification code sent, proceed to verification step
                    setStep("verification");
                } else if (sendResult.isExistingUser) {
                    // User exists but wrong password
                    setError(getErrorMessage("CredentialsSignin"));
                } else {
                    setError(sendResult.message);
                }
            } else if (result?.ok) {
                // Login successful (no error and ok is true)
                shouldKeepLoading = true;
                setIsEntering(true);
                const session = await getSession();
                const systemRole = (session?.user as { systemRole?: string })?.systemRole;
                const targetPath = systemRole === "SUPER_ADMIN" ? "/admin" : "/dashboard";
                router.push(targetPath);
                router.refresh();
            } else {
                setError(getErrorMessage("Default"));
            }
        } catch (e) {
            console.error("[Login] Exception:", e);
            setError(t.auth.loginFailed);
        } finally {
            if (!shouldKeepLoading) {
                setLoading(false);
            }
        }
    };

    // Handle verification code submission
    const handleVerify = async (e?: FormEvent) => {
        if (e) e.preventDefault();
        setLoading(true);
        setError("");

        if (!verificationCode) {
            setError(t.auth.enterAllFields);
            setLoading(false);
            return;
        }

        try {
            // Register the new user
            const result = await registerWithEmailSimple(email, verificationCode, password);
            if (result.success) {
                // Auto login after registration
                const loginResult = await signIn("credentials", {
                    email,
                    password,
                    redirect: false,
                });

                if (loginResult?.ok) {
                    setIsEntering(true);
                    const session = await getSession();
                    const systemRole = (session?.user as { systemRole?: string })?.systemRole;
                    const targetPath = systemRole === "SUPER_ADMIN" ? "/admin" : "/dashboard";
                    router.push(targetPath);
                    router.refresh();
                } else {
                    setError(t.auth.loginFailed);
                }
            } else {
                setError(result.message);
            }
        } catch (e) {
            console.error(e);
            setError(t.auth.registerFailed);
        } finally {
            if (!isEntering) {
                setLoading(false);
            }
        }
    };

    // Edit email - go back to credentials step
    const handleEditEmail = () => {
        setStep("credentials");
        setVerificationCode("");
        setError("");
    };

    // Verification code step
    if (step === "verification") {
        return (
            <div className="space-y-8" data-auth-login>
                {authFormOverrides}
                <div className="text-center">
                    <h1 className="text-[32px] font-semibold text-zinc-900 dark:text-zinc-50">
                        {t.auth.verifyEmail}
                    </h1>
                    <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                        {t.auth.enterVerificationCode}
                    </p>
                </div>

                <form className="space-y-6" onSubmit={handleVerify}>
                    {/* Error message */}
                    {error && (
                        <div className={errorClassName}>
                            {error}
                        </div>
                    )}

                    {/* Email display with edit button */}
                    <div className="space-y-2">
                        <Label className="text-sm text-zinc-600 dark:text-zinc-300">{t.auth.email}</Label>
                        <div className="flex items-center justify-between px-4 py-3 border border-zinc-200 rounded-xl dark:border-white/8 dark:bg-[#17191c]/55">
                            <span className="text-lg font-medium text-zinc-900 dark:text-zinc-100">{email}</span>
                            <button
                                type="button"
                                onClick={handleEditEmail}
                                className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-zinc-300 dark:hover:text-primary"
                            >
                                {t.auth.editEmail}
                            </button>
                        </div>
                    </div>

                    {/* Verification code input */}
                    <div className="space-y-2">
                        <Label htmlFor="code" className="text-sm text-zinc-600 dark:text-zinc-300">{t.auth.verificationCode}</Label>
                        <div className="relative">
                            <Input
                                id="code"
                                ref={codeInputRef}
                                type="text"
                                autoComplete="one-time-code"
                                value={verificationCode}
                                onChange={(e) => setVerificationCode(e.target.value)}
                                placeholder="••••••"
                                className={inputClassName}
                            />
                        </div>
                    </div>

                    {/* Submit button */}
                    <Button
                        type="submit"
                        disabled={loading || !canVerify}
                        className={cn(
                            canVerify ? primaryButtonClassName : disabledButtonClassName,
                            "disabled:opacity-100"
                        )}
                    >
                        {loading ? (
                            <>
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                {t.auth.verifying}
                            </>
                        ) : (
                            t.auth.registerAndLogin
                        )}
                    </Button>

                    <div className="w-full flex justify-center mt-4">
                        <button
                            type="button"
                            onClick={handleEditEmail}
                            className="text-sm text-zinc-500 transition-colors hover:text-zinc-900 dark:text-zinc-500 dark:hover:text-zinc-100"
                        >
                            {t.auth.backToLogin}
                        </button>
                    </div>

                    <div className="mt-4 text-center text-xs text-zinc-400 dark:text-zinc-600">
                        {language === "cn" ? (
                            <>
                                登录即代表您已同意
                                <UserAgreementModal>
                                    <span className={agreementLinkClassName}>
                                        《用户协议》
                                    </span>
                                </UserAgreementModal>
                                和
                                <Link href="/privacy" className={agreementLinkClassName} target="_blank">隐私政策</Link>
                            </>
                        ) : (
                            <>
                                By continuing, you agree to our
                                <UserAgreementModal>
                                    <span className={agreementLinkClassName}>
                                        User Agreement
                                    </span>
                                </UserAgreementModal>
                                and
                                <Link href="/privacy" className={agreementLinkClassName} target="_blank">Privacy Policy</Link>
                            </>
                        )}
                    </div>
                </form>

                <FullPageLoader
                    isLoading={isEntering}
                    text={language === "cn" ? "正在进入系统..." : "Entering System..."}
                />
            </div >
        );
    }

    // Credentials step (default)
    return (
        <div className="space-y-8" data-auth-login>
            {authFormOverrides}
            <div className="text-center">
                <h1 className="text-[32px] font-semibold text-zinc-900 dark:text-zinc-50">
                    {t.auth.loginOrRegister}
                </h1>
                <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                    {t.auth.newUserWillRegister}
                </p>
            </div>

            <form className="space-y-6" onSubmit={handleSubmit}>
                {/* Error message */}
                {error && (
                    <div className={errorClassName}>
                        {error}
                    </div>
                )}

                {/* Email input */}
                <div className="space-y-2">
                    <Label htmlFor="email" className="text-sm text-zinc-600 dark:text-zinc-400">{t.auth.email}</Label>
                    <Input
                        id="email"
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        className={inputClassName}
                    />
                </div>

                {/* Password input */}
                <div className="relative">
                    <Label htmlFor="password" className="text-sm text-zinc-600 dark:text-zinc-400">{t.auth.password}</Label>
                    <div className="relative mt-2">
                        <Input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={cn(inputClassName, "pr-12")}
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-200"
                            tabIndex={-1}
                        >
                            {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                        </button>
                    </div>
                    <Link
                        href="/forgot-password"
                        className="absolute right-0 top-0 text-sm text-zinc-500 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-primary"
                        tabIndex={-1}
                    >
                        {t.auth.forgotPassword}
                    </Link>
                </div>

                {/* Submit button */}
                <Button
                    type="submit"
                    disabled={loading || !canSubmit}
                    className={cn(
                        canSubmit ? primaryButtonClassName : disabledButtonClassName,
                        "disabled:opacity-100"
                    )}
                >
                    {loading ? (
                        <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            {t.auth.processing}
                        </>
                    ) : (
                        t.auth.loginOrRegister
                    )}
                </Button>

                <div className="mt-4 text-center text-xs text-zinc-400 dark:text-zinc-600">
                    {language === "cn" ? (
                        <>
                            登录即代表您已同意
                            <UserAgreementModal>
                                <span className={agreementLinkClassName}>
                                    《用户协议》
                                </span>
                            </UserAgreementModal>
                            和
                            <Link href="/privacy" className={agreementLinkClassName} target="_blank">隐私政策</Link>
                        </>
                    ) : (
                        <>
                            By continuing, you agree to our
                            <UserAgreementModal>
                                <span className={agreementLinkClassName}>
                                    User Agreement
                                </span>
                            </UserAgreementModal>
                            and
                            <Link href="/privacy" className={agreementLinkClassName} target="_blank">Privacy Policy</Link>
                        </>
                    )}
                </div>
            </form>

            <FullPageLoader
                isLoading={isEntering}
                text={language === "cn" ? "正在进入系统..." : "Entering System..."}
            />
        </div>
    );
}
