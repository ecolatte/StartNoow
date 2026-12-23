import 'next-auth'

declare module 'next-auth' {
    interface User {
        id: string
        phone?: string
    }

    interface Session {
        user: {
            id: string
            email?: string | null
            name?: string | null
            phone?: string
            image?: string | null
        }
    }
}

declare module 'next-auth/jwt' {
    interface JWT {
        id: string
        phone?: string
    }
}
