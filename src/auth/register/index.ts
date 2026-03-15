import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand, GetCommand } from '@aws-sdk/lib-dynamodb';
import * as bcrypt from 'bcryptjs';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const TABLE_NAME = process.env.USERS_TABLE!;

export const handler = async (event: any): Promise<any> => {
  console.log('Received event:', JSON.stringify({
    httpMethod: event.httpMethod,
    headers: event.headers,
    queryStringParameters: event.queryStringParameters,
    body: event.body,
    isBase64Encoded: event.isBase64Encoded
  }, null, 2));

  // Handle OPTIONS preflight request
  if (event.httpMethod === 'OPTIONS') {
    console.log('Handling OPTIONS request');
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization'
      },
      body: JSON.stringify({ message: 'CORS preflight response' })
    };
  }

  // Handle POST request
  if (event.httpMethod !== 'POST') {
    console.log('Invalid HTTP method:', { method: event.httpMethod });
    return {
      statusCode: 405,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization'
      },
      body: JSON.stringify({ error: 'Method not allowed' })
    };
  }

  try {
    console.log('Processing POST request');

    // Parse the JSON body
    let body;
    if (!event.body) {
      console.log('No request body provided');
      return {
        statusCode: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'Request body is required' })
      };
    }

    console.log('Parsing request body:', { rawBody: event.body, isBase64Encoded: event.isBase64Encoded });
    if (event.isBase64Encoded) {
      const decodedBody = Buffer.from(event.body, 'base64').toString('utf-8');
      body = JSON.parse(decodedBody);
    } else {
      body = JSON.parse(event.body);
    }
    console.log('Parsed body:', JSON.stringify(body));

    const { email, userName, password } = body;

    // Validate inputs
    if (!email || !userName || !password) {
      console.log('Missing required fields:', { email, userName, password });
      return {
        statusCode: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'Email, userName, and password are required' })
      };
    }

    if (!isValidEmail(email)) {
      console.log('Invalid email format:', { email });
      return {
        statusCode: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'Invalid email format' })
      };
    }

    // Check for existing user
    console.log('Checking for existing user:', { email });
    const existingUser = await docClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { email }
      })
    );
    console.log('Existing user check result:', JSON.stringify(existingUser));

    if (existingUser.Item) {
      console.log('User already exists:', { email });
      return {
        statusCode: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'User already exists' })
      };
    }

    // Hash password and save user
    console.log('Hashing password for user:', { email });
    const hashedPassword = await bcrypt.hash(password, 10);
    console.log('Saving new user to DynamoDB:', { email, userName });
    await docClient.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: {
          email,
          userName,
          password: hashedPassword
        }
      })
    );

    console.log('User registered successfully:', { email });
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization'
      },
      body: JSON.stringify({ message: 'User registered successfully' })
    };
  } catch (error) {
    console.error('Error registering user:', {
      message: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined
    });
    return {
      statusCode: 500,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization'
      },
      body: JSON.stringify({
        error: 'Failed to register user',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    };
  }
};

function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}