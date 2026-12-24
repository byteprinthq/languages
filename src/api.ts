import { http, httpErrorToHuman, toast } from '@pterodactyl/sdk';

export interface Offered {
    code: string;
    name: string;
}
/** Written into the page by php/SpeakLanguage.php. */
export const page = (): { language: string; languages: Offered[] } => ({ language: document.documentElement.lang.slice(0, 2) || 'en', languages: [], ...(window as { langs?: object }).langs });

export const remember = (code: string, fresh: boolean) => {
    const secure = location.protocol === 'https:' ? '; secure' : '';
    document.cookie = `langs_language=${code}; path=/; max-age=31536000; samesite=lax${secure}`;
    document.cookie = `langs_fresh=1; path=/; max-age=${fresh ? 3600 : 0}; samesite=lax${secure}`;
};


export interface Language extends Offered {
    english: string;
    ours: boolean;
    on: boolean;
    done: number;
    changed: number;
    people: number;
}
export interface Overview {
    languages: Language[];
    total: number;
    default: string;
    visitors: 'browser' | 'default';
    fixed: boolean;
    undecided: number;
    /** Accounts moved to the panel's language that can go back. */
    moved: number;
}
export interface Row {
    key: string;
    english: string;
    ours: string | null;
    own: string | null;
}
export interface Rows {
    rows: Row[];
    total: number;
    page: number;
    pages: number;
}
export const base = '/api/admin/extensions/languages';
export const why = (error: unknown): string => {
    const detail = (error as { response?: { data?: { errors?: { detail?: string }[] } } }).response?.data?.errors?.[0]?.detail;
    return detail ?? httpErrorToHuman(error);
};
export const say = (title: string, error: unknown) => toast.error(title, { description: why(error) });
export { http };
