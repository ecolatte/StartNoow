"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Menu, X, Globe, LayoutDashboard, LogOut } from "lucide-react";
import { useState, useEffect } from "react";
import { useLanguage } from "@/components/marketing/language-provider";
import { useSession, signOut } from "next-auth/react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FullPageLoader } from "@/components/ui/full-page-loader";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const { t, language, setLanguage } = useLanguage();
  const { data: session, status } = useSession();

  const navItems = [
    { name: t.nav.home, href: "/" },
    { name: t.nav.features, href: "/features" },
    { name: t.nav.pricing, href: "/pricing" },
    { name: t.nav.changelog, href: "/changelog" },
    { name: t.nav.support, href: "/help" },
  ];

  const isActiveNavItem = (href: string) => {
    if (href === "/") {
      return pathname === "/";
    }

    return pathname === href || pathname.startsWith(`${href}/`);
  };

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const userInitial = session?.user?.name?.charAt(0) || session?.user?.email?.charAt(0) || "U";

  const handleSignOut = async () => {
    await signOut({ redirect: false });
    router.push("/");
  };

  return (
    <header
      className={cn(
        "fixed top-0 z-50 w-full transition-all duration-300",
        scrolled
          ? "border-b border-white/10 bg-black/50 backdrop-blur-md"
          : "border-transparent bg-transparent"
      )}
    >
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-1.5 group">
          <div className="relative h-10 w-10">
            <Image src="/startnoow-logo.svg" alt="StartNoow Logo" fill className="object-contain" priority />
          </div>
          <span className="text-lg font-bold text-white tracking-tight">
            StartNoow
          </span>
        </Link>

        {/* Desktop Navigation */}
        <div className="hidden md:flex md:items-center md:gap-8">
          {navItems.map((item) => (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "text-sm font-medium transition-colors",
                isActiveNavItem(item.href)
                  ? "text-white"
                  : "text-zinc-400 hover:text-white"
              )}
            >
              {item.name}
            </Link>
          ))}
        </div>

        {/* Right Side Actions */}
        <div className="hidden md:flex md:items-center md:gap-4">
          {/* Language Switcher - 固定宽度防止布局移动 */}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="w-[72px] text-zinc-400 hover:text-white hover:bg-white/10 justify-center gap-1.5"
              >
                <Globe className="h-4 w-4 shrink-0" />
                <span className="text-xs">{language === "cn" ? "中文" : "EN"}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="bg-zinc-900 border-white/10 text-zinc-200">
              <DropdownMenuItem
                onClick={() => setLanguage("en")}
                className={cn("cursor-pointer focus:bg-white/10 focus:text-white", language === "en" && "text-blue-400")}
              >
                English
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setLanguage("cn")}
                className={cn("cursor-pointer focus:bg-white/10 focus:text-white", language === "cn" && "text-blue-400")}
              >
                中文
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* 用户登录状态 */}
          {status === "loading" ? (
            <div className="w-8 h-8 rounded-full bg-zinc-800 animate-pulse" />
          ) : session?.user ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full h-9 w-9 hover:bg-white/10">
                  <Avatar className="h-8 w-8 border border-white/20">
                    <AvatarFallback className="bg-linear-to-br from-blue-500 to-purple-600 text-white text-sm font-medium">
                      {userInitial}
                    </AvatarFallback>
                  </Avatar>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 bg-zinc-900 border-white/10 text-zinc-200">
                <div className="px-3 py-2 border-b border-white/10">
                  <p className="text-sm font-medium text-white">{session.user.name || "用户"}</p>
                  <p className="text-xs text-zinc-400 truncate">{session.user.email}</p>
                </div>
                <DropdownMenuItem
                  onClick={() => {
                    setIsNavigating(true);
                    router.push("/dashboard");
                  }}
                  className="cursor-pointer focus:bg-white/10 focus:text-white"
                >
                  <LayoutDashboard className="mr-2 h-4 w-4" />
                  {language === "cn" ? "进入团队" : "Go to Team"}
                </DropdownMenuItem>
                <DropdownMenuSeparator className="bg-white/10" />
                <DropdownMenuItem
                  onClick={handleSignOut}
                  className="cursor-pointer text-red-400 focus:bg-red-500/10 focus:text-red-400"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  {language === "cn" ? "退出登录" : "Sign Out"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              asChild
              size="sm"
              className="bg-white text-black hover:bg-zinc-200 font-medium"
            >
              <Link href="/login">{t.nav.getStarted}</Link>
            </Button>
          )}
        </div>

        {/* Mobile Menu Button */}
        <button
          className="md:hidden p-2 text-zinc-400 hover:text-white"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        >
          {mobileMenuOpen ? (
            <X className="h-6 w-6" />
          ) : (
            <Menu className="h-6 w-6" />
          )}
        </button>
      </nav>

      {/* Mobile Menu */}
      {mobileMenuOpen && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          className="md:hidden border-t border-white/10 bg-black/90 backdrop-blur-xl"
        >
          <div className="px-4 py-4 space-y-4">
            {navItems.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  "block text-sm font-medium",
                  isActiveNavItem(item.href)
                    ? "text-white"
                    : "text-zinc-400 hover:text-white"
                )}
                onClick={() => setMobileMenuOpen(false)}
              >
                {item.name}
              </Link>
            ))}

            <div className="flex items-center gap-4 py-2 border-t border-white/10 border-b">
              <button
                onClick={() => setLanguage("en")}
                className={cn("text-sm font-medium", language === "en" ? "text-blue-400" : "text-zinc-400")}
              >
                English
              </button>
              <button
                onClick={() => setLanguage("cn")}
                className={cn("text-sm font-medium", language === "cn" ? "text-blue-400" : "text-zinc-400")}
              >
                中文
              </button>
            </div>

            <div className="pt-2">
              {session?.user ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-3 px-2 py-2">
                    <Avatar className="h-8 w-8 border border-white/20">
                      <AvatarFallback className="bg-linear-to-br from-blue-500 to-purple-600 text-white text-sm font-medium">
                        {userInitial}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-white">{session.user.name || "用户"}</p>
                      <p className="text-xs text-zinc-400">{session.user.email}</p>
                    </div>
                  </div>
                  <Button
                    asChild
                    className="w-full bg-white text-black hover:bg-zinc-200 cursor-pointer"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setIsNavigating(true);
                      // Link component handles navigation, but we want to show loader.
                      // Actually Button asChild with Link inside...
                      // If we use onClick on Button, it fires. 
                      // But Link href is processed by Next.js.
                      // To be safe and consistent with previous, I'll keep Link but maybe I should just use router.push here too for consistency?
                      // The original code was:
                      // <Link href="/dashboard"> ... </Link>
                      // Let's change it to a button that uses router.push to ensure we control the flow or just keep Link and assume isNavigating shows up.
                      // Actually, I can just not use asChild and use onClick.
                    }}
                  >
                    <div onClick={(e) => {
                      e.preventDefault();
                      setMobileMenuOpen(false);
                      setIsNavigating(true);
                      router.push("/dashboard");
                    }} className="flex items-center justify-center w-full h-full">
                      <LayoutDashboard className="mr-2 h-4 w-4" />
                      {language === "cn" ? "进入团队" : "Go to Team"}
                    </div>
                  </Button>
                  <Button
                    variant="outline"
                    className="w-full border-white/20 text-red-400 hover:bg-red-500/10"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleSignOut();
                    }}
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    {language === "cn" ? "退出登录" : "Sign Out"}
                  </Button>
                </div>
              ) : (
                <Button asChild className="w-full bg-white text-black hover:bg-zinc-200">
                  <Link href="/login">{t.nav.getStarted}</Link>
                </Button>
              )}
            </div>
          </div>
        </motion.div>
      )}

      <FullPageLoader
        isLoading={isNavigating}
        text={language === "cn" ? "正在进入团队..." : "Entering Team..."}
      />
    </header>
  );
}
