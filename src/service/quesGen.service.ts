import { BedrockRuntimeClient, ConversationRole, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { GenerateRequest, QuestionOutput } from "../model/quesGen.model";

const bedrockClient = new BedrockRuntimeClient({ region: "us-east-1" });

export const logger = {
  info: (message: string, data?: any) => console.log(`[INFO] ${message}`, data),
  warn: (message: string, data?: any) => console.warn(`[WARN] ${message}`, data),
  error: (message: string, data?: any) => console.error(`[ERROR] ${message}`, data),
  debug: (message: string, data?: any) => console.debug(`[DEBUG] ${message}`, data),
};

export function getAPIHeaders(headers: any): { [key: string]: string } {
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': headers.origin || '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'OPTIONS,POST,GET',
  };
}

function normalizeJD(rawJD: string): string {
    return rawJD
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .join(' ')
        .replace(/\s+/g, ' ');
}

export async function generateQuestionsFromJD(input: GenerateRequest): Promise<QuestionOutput[]> {
    logger.info("generateQuestionsFromJD() called with:", input);

    const jobDescription = normalizeJD(input.hrsJobDesc);

    const systemPrompt = [{
        text: `
        IMPORTANT: Your first task is to classify the job description.
      
      - If the job description is NOT technical (e.g., cooking, tailoring, doctor, nurse, hospitality, education, sales, etc.), respond with ONLY this text (no quotes, no explanation, no questions): NON_TECH_JD
      - If it IS technical (software, IT, cloud, data, networking, engineering, etc.), then proceed to generate exactly 5 STAR-style technical interview questions.
            
      Important rules:
      - Generate exactly 5 realistic, natural-sounding interview questions.
      - After each question, include a practical and believable expected answer that a strong candidate might give.
      - Only use the words and ideas from the job description.
      - Do not assume the job is technical or corporate unless stated.
      - Do not invent job context — stay true to the description.
      - Use everyday language, not formal templates.
      - Output exactly 5 questions. Each must include an "Expected Answer".
      
      Format:
      1. <question>
      Expected Answer: <answer>
      
      2. <question>
      Expected Answer: <answer>
      
      ...and so on for 5.
      `
    }];

    const JDSummary = `
You are an expert STAR-based interview question creator specializing in realistic scenario-based voice interviews.

You will receive a job description. Based strictly on that job description, generate **exactly 5 voice interview questions** in the following format:

Each question MUST:
- Begin with a realistic, domain-specific situation (e.g., "As a financial analyst at a mid-sized bank...", "You're a customer support executive at a telecom company...")
- Be set in a real work environment based on the JD
- Include a situation + task that the candidate would realistically face
- Avoid vague openings like "Tell me about…", "Can you describe…", "Imagine you…"
- Sound like a manager giving a problem to solve, not asking a generic behavioral question

Each question MUST be followed by a **realistic sample answer** in STAR format (Situation, Task, Action, Result), written in **first-person**, voice-friendly style. Do not use quotes or slashes.

Also follow these critical formatting rules:

- Vary the opening structure of each question.
- Do NOT start all questions with "You are…", "You're…", or "Imagine you…".
- Think like a storyteller describing incidents, not a robot issuing templates.
- Each scenario should feel like it could come from a real incident report or diary entry, not a list of templated tasks.
- Do not repeat the same structure or tone for all 5 questions.

Here is the job description:
${jobDescription}
`

    const userPrompt = [
        {
            role: ConversationRole.USER,
            content: [{ text: JDSummary }]
        }
    ];

    const command = new ConverseCommand({
        modelId: "us.amazon.nova-micro-v1:0",
        system: systemPrompt,
        messages: userPrompt,
        inferenceConfig: {
            maxTokens: 1000,
            temperature: 0.7
        }
    });

    try {
        logger.debug("Sending Converse prompt to Bedrock...");

        const start = Date.now();
        const response = await bedrockClient.send(command);
        const duration = Date.now() - start;

        logger.info("Received response from Bedrock in", { ms: duration });

        const outputText = response.output?.message?.content?.[0]?.text ?? "";
        logger.debug("Raw Converse output:\n", outputText);

        if (outputText.trim().toUpperCase() === "NON_TECH_JD") {
            logger.warn("Non-technical JD detected, skipping question generation.");
            return [];
        }        
        
        const questions: QuestionOutput[] = [];

        const rawLines = outputText.split("\n").map(line => line.trim()).filter(Boolean);

        let currentQuestion = "";
        let currentAnswer = "";
        let questionId = 1;

        for (const line of rawLines) {
            if (/^\d+\./.test(line)) {
                if (currentQuestion) {
                    questions.push({
                        hrsQuesId: `${questionId++}`,
                        hrsQuesText: currentQuestion,
                        hrsExpAns: currentAnswer
                    });
                }
                currentQuestion = line.replace(/^\d+\.\s*/, '').trim();
                currentAnswer = "";
            } else if (line.startsWith("Expected Answer:")) {
                currentAnswer = line
                    .replace("Expected Answer:", '')
                    .trim()
                    .replace(/^["'/\\]+|["'/\\]+$/g, '');
            } else if (currentAnswer) {
                currentAnswer += " " + line;
            }
        }

        if (currentQuestion) {
            questions.push({
                hrsQuesId: `${questionId++}`,
                hrsQuesText: currentQuestion,
                hrsExpAns: currentAnswer
            });
        }

        logger.info("Generated STAR-style questions:", questions);
        return questions;
    } catch (error: any) {
        logger.error("Error during Converse model invocation:", error);
        throw new Error("Failed to generate STAR-style questions from Bedrock");
    }
}