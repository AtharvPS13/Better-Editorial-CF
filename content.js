/**
 * CONFIGURATION
 */
const CF_HANDLE = "Atharv_S_13"; 
const GEMINI_API_KEY = "AIzaSyCllJKX61ZT3YPT78xYeQGSOCLF9uQo130"; 

// --- HELPER: Pure CSS/HTML Math Formatter ---
// Converts $a_i$ to a<sub>i</sub> and $n^2$ to n<sup>2</sup> without LaTeX libraries
function formatMath(text) {
    if (!text) return "";
    
    // Convert $...$ blocks into styled spans for professional math look
    let html = text.replace(/\$(.*?)\$/g, (match, content) => {
        let clean = content
            .replace(/_\{(.*?)\}/g, '<sub>$1</sub>') // Complex subscripts: a_{idx}
            .replace(/_(.)/g, '<sub>$1</sub>')       // Simple subscripts: a_i
            .replace(/\^\{(.*?)\}/g, '<sup>$1</sup>') // Complex exponents: n^{k+1}
            .replace(/\^(.)/g, '<sup>$1</sup>')       // Simple exponents: n^2
            .replace(/\\le/g, '≤')
            .replace(/\\ge/g, '≥')
            .replace(/\\dots/g, '...')
            .replace(/\\cdots/g, '⋯')
            .replace(/\\neq/g, '≠')
            .replace(/\\times/g, '×');
            
        return `<span style="font-family: 'Times New Roman', Times, serif; font-style: italic; font-weight: 500; font-size: 1.15em; color: #000;">${clean}</span>`;
    });

    return html.replace(/\n/g, '<br>');
}

// --- DATA FETCHING ---
async function fetchProblemStatement(url) {
    try {
        const response = await fetch(url);
        const html = await response.text();
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, "text/html");
        const statement = doc.querySelector('.problem-statement');
        
        const tags = Array.from(doc.querySelectorAll('.tag-box')).map(t => t.innerText.trim()).join(', ');
        const ratingMatch = html.match(/title="Difficulty">[\s\S]*?(\d+)/);
        
        return {
            text: statement ? statement.innerText.trim() : "Statement not found.",
            tags: tags || "None",
            difficulty: ratingMatch ? ratingMatch[1] : "Unknown"
        };
    } catch (e) { return { text: "Error", tags: "Error", difficulty: "Error" }; }
}

async function fetchUserRating(handle) {
    try {
        const response = await fetch(`https://codeforces.com/api/user.info?handles=${handle}`);
        const data = await response.json();
        return data.status === "OK" ? data.result[0].rating || "Unrated" : "Unknown";
    } catch (e) { return "API Error"; }
}

async function callGemini(prompt) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${GEMINI_API_KEY}`;
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            safetySettings: [{ category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" }]
        })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    return data.candidates[0].content.parts[0].text;
}

// --- UI INJECTION ---
function displayResponse(btn, title, jsonResponse) {
    const existing = btn.parentElement.nextElementSibling;
    if (existing && existing.classList.contains('gemini-response-container')) existing.remove();

    // Cleaning pass: Ensure response starts at Hint 1
    const startIndex = jsonResponse.indexOf('###');
    const cleanedResponse = startIndex !== -1 ? jsonResponse.substring(startIndex) : jsonResponse;

    const container = document.createElement('div');
    container.className = 'gemini-response-container';
    container.style = `
        margin: 15px 0; padding: 15px; background: #ffffff; 
        border: 1px solid #b9b9b9; border-radius: 8px; 
        font-family: verdana, arial, sans-serif; 
        box-shadow: 0 4px 12px rgba(0,0,0,0.1);
    `;

    const sections = cleanedResponse.split('###');
    let htmlContent = `<h3 style="color:#3b5998; margin-top:0; border-bottom: 2px solid #3b5998; padding-bottom: 8px; font-size: 17px;">AI Coach Editorial: ${title}</h3>`;

    sections.forEach(section => {
        if (!section.trim()) return;
        const lines = section.trim().split('\n');
        const header = lines[0].trim();
        const body = lines.slice(1).join('\n').trim();

        const isCode = header.toLowerCase().includes("code") || (header.toLowerCase().includes("solution") && !header.toLowerCase().includes("explanation"));

        htmlContent += `
            <div class="spoiler" style="margin-top:12px;">
                <b class="spoiler-title" style="cursor:pointer; color:#3b5998; text-decoration: underline; font-size: 14px;">${header}</b>
                <div class="spoiler-content" style="display:none; margin-top:8px; padding: 12px; background: #fcfcfc; border: 1px solid #e0e0e0; border-radius: 4px;">
                    ${isCode ? 
                        `<pre style="margin:0; font-family: 'Consolas', 'Monaco', monospace; overflow-x:auto; line-height: 1.45; font-size: 13px; color: #222;">${body}</pre>` : 
                        `<div style="line-height: 1.6; font-size: 14.5px; color: #333;">${formatMath(body)}</div>`
                    }
                </div>
            </div>`;
    });

    container.innerHTML = htmlContent;
    btn.parentElement.after(container);

    container.querySelectorAll('.spoiler-title').forEach(t => {
        t.onclick = () => {
            const content = t.nextElementSibling;
            content.style.display = content.style.display === 'none' ? 'block' : 'none';
        };
    });
}

// --- MAIN CONTROLLER ---
async function handleGeminiProcess(btn, problemUrl, problemTitle) {
    btn.innerText = "⏳ Coaching...";
    btn.disabled = true;
    try {
        const [userRating, problemData] = await Promise.all([
            fetchUserRating(CF_HANDLE),
            fetchProblemStatement(problemUrl)
        ]);

        let editorialText = "";
        let blogBody = document.querySelector('.ttypography');
        let allLinks = Array.from(blogBody.querySelectorAll('a[href*="/problem/"]'));
        let currentLinkIndex = allLinks.findIndex(l => l.innerText.trim() === problemTitle);
        let nextLink = allLinks[currentLinkIndex + 1];
        let currentNode = btn.parentElement.nextElementSibling;

        while (currentNode && (!nextLink || !currentNode.contains(nextLink))) {
            editorialText += currentNode.innerText + "\n";
            currentNode = currentNode.nextElementSibling;
        }

        const finalPrompt = `
        STRICT COMMAND: DO NOT include any introductory text. START IMMEDIATELY with "### Hint 1". 
        STRICT COMMAND: Wrap math variables in $ signs (e.g. $a_i$, $n^2$) for proper rendering.

        You are a master competitive programming coach. Assume you are preparing a very detailed editorial/expanding upon the original editorial for a question that is given below. Assess the user's
        rating, problem's rating, problem's topics, problem statement, official editorial solution.

        here are the rules you are supposed to follow, while giving out the editorial.

        Follow the editorial's logic if given, but give out an explanation depending upon the user's rating and the problem's rating. If the problem rating is x, and
        user's rating is y, if x>y+300, provide a very patient and detailed explanation, with links from online resources for the complex algorithms/data-structures 
        used to solve the problem. if x < y -300, then you can give a more brief explanation, without resources from online. If the problem is in between this
        rating range, then balance out based on the problem's toughness.

        Before the main explanation, you are supposed to give out 3-6 Hints, which dont exceed more 2 lines. The hints should be concise, and makes the user think
        according to their experience. If x < y - 300, the hints should be more subtle, and no need more than 3-4 hints. If x > y+300, then give out 5-6 hints,
        which are less subtle. In between these rating ranges, balance out based on the problem's toughness.

        After the hints, and the explanaiton, give out the code in c++. Follow the editorial's code only, but format it better, make the code more understandable,
        removing complex templates, weird macros. Add in properly formated comments (dont over add comments), and make sure to make the code readable.

        Here is your required information

        USER RATING: ${userRating}
        PROBLEM: ${problemTitle} (${problemData.difficulty})
        TAGS: ${problemData.tags}
        
        CONTEXT:
        STATEMENT: ${problemData.text}
        OFFICIAL EDITORIAL: ${editorialText}

        Format EXACTLY with these ### markers:
        ### Hint 1
        ### Hint 2
        ### Hint 3
        ### Solution Explanation
        ### C++ Solution
        `.trim();
        
        const aiResponse = await callGemini(finalPrompt);
        displayResponse(btn, problemTitle, aiResponse);
        btn.innerText = "✅ Advice Ready";
        btn.disabled = false;
    } catch (err) {
        btn.innerText = "❌ Error";
        btn.disabled = false;
        console.error(err);
    }
}

// --- DEBOUNCED INJECTION ENGINE ---
let injectTimer;
function inject() {
    clearTimeout(injectTimer);
    injectTimer = setTimeout(() => {
        const blogBody = document.querySelector('.ttypography');
        if (!blogBody) return;
        const links = blogBody.querySelectorAll('a[href*="/problem/"]');
        links.forEach(link => {
            if (link.dataset.injected) return;
            link.dataset.injected = "true";
            const btn = document.createElement('button');
            btn.innerText = "AI Hints";
            btn.style = "margin-left: 10px; padding: 3px 10px; background: #3b5998; color: white; border: none; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight: bold;";
            btn.onclick = (e) => { e.preventDefault(); handleGeminiProcess(btn, link.href, link.innerText.trim()); };
            link.parentNode.insertBefore(btn, link.nextSibling);
        });
    }, 300);
}

const observer = new MutationObserver(inject);
observer.observe(document.body, { childList: true, subtree: true });
inject();