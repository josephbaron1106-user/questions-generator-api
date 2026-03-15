import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand } from '@aws-sdk/lib-dynamodb';
import { APIGatewayProxyHandler } from 'aws-lambda';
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

    const { email, password } = body;

    // Validate inputs
    if (!email || !password) {
      console.log('Missing required fields:', { email, password });
      return {
        statusCode: 400,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'Email and password are required' })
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

    // Fetch user
    console.log('Fetching user from DynamoDB:', { email });
    const result = await docClient.send(
      new GetCommand({
        TableName: TABLE_NAME,
        Key: { email }
      })
    );
    console.log('User fetch result:', JSON.stringify(result));

    if (!result.Item) {
      console.log('User not found:', { email });
      return {
        statusCode: 401,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'Invalid credentials' })
      };
    }

    // Verify password
    console.log('Verifying password for user:', { email });
    const passwordMatch = await bcrypt.compare(password, result.Item.password);
    if (!passwordMatch) {
      console.log('Password mismatch for user:', { email });
      return {
        statusCode: 401,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'POST,OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type,Authorization'
        },
        body: JSON.stringify({ error: 'Invalid credentials' })
      };
    }

    console.log('Login successful for user:', { email });
    return {
      statusCode: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization'
      },
      body: JSON.stringify({
        message: 'Login successful',
        user: {
          email: result.Item.email,
          userName: result.Item.userName
        }
      })
    };
  } catch (error) {
    console.error('Error logging in user:', {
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
        error: 'Failed to login',
        message: error instanceof Error ? error.message : 'Unknown error'
      })
    };
  }
};

function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}