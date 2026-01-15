import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface EmailRequest {
  notificationType: 'leave' | 'attendance' | 'travel' | 'document';
  data: any;
}

interface SMTPSettings {
  host: string;
  port: number;
  username: string;
  password: string;
  from_email: string;
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { notificationType, data }: EmailRequest = await req.json();

    // Get SMTP settings
    const { data: smtpData, error: smtpError } = await supabase
      .from('smtp_settings')
      .select('*')
      .eq('is_active', true)
      .single();

    if (smtpError || !smtpData) {
      throw new Error('SMTP settings not configured');
    }

    const smtpSettings: SMTPSettings = smtpData;

    // Generate email content based on notification type
    let emailContent = generateEmailContent(notificationType, data);
    
    // Send email using SMTP
    const emailResult = await sendEmail(smtpSettings, emailContent);

    return new Response(JSON.stringify({ success: true, result: emailResult }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('Error sending email:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});

function generateEmailContent(type: string, data: any) {
  switch (type) {
    case 'leave':
      return {
        to: data.manager_email || data.employee_email,
        subject: `Leave Request - ${data.employee_name}`,
        text: `A new leave request has been submitted by ${data.employee_name}.

Leave Type: ${data.leave_type}
Start Date: ${data.start_date}
End Date: ${data.end_date}
Working Days: ${data.working_days}
Reason: ${data.reason || 'No reason provided'}

Please review this request in the HRMS system.`,
        html: `
          <h2>New Leave Request</h2>
          <p>A new leave request has been submitted by <strong>${data.employee_name}</strong>.</p>
          <ul>
            <li><strong>Leave Type:</strong> ${data.leave_type}</li>
            <li><strong>Start Date:</strong> ${data.start_date}</li>
            <li><strong>End Date:</strong> ${data.end_date}</li>
            <li><strong>Working Days:</strong> ${data.working_days}</li>
            <li><strong>Reason:</strong> ${data.reason || 'No reason provided'}</li>
          </ul>
          <p>Please review this request in the HRMS system.</p>
        `
      };

    case 'attendance':
      return {
        to: data.manager_email,
        subject: `Attendance Review Required - ${data.employee_name}`,
        text: `${data.employee_name} checked in outside the office zone and requires review.

Check-in Time: ${data.check_in_time}
Location: Outside office zone

Please review this attendance record in the HRMS system.`,
        html: `
          <h2>Attendance Review Required</h2>
          <p><strong>${data.employee_name}</strong> checked in outside the office zone and requires review.</p>
          <ul>
            <li><strong>Check-in Time:</strong> ${data.check_in_time}</li>
            <li><strong>Location:</strong> Outside office zone</li>
          </ul>
          <p>Please review this attendance record in the HRMS system.</p>
        `
      };

    case 'travel':
      return {
        to: data.manager_email || data.finance_email,
        subject: `Travel Request - ${data.employee_name}`,
        text: `A travel request has been submitted by ${data.employee_name}.

From: ${data.from_location}
To: ${data.to_location}
Departure: ${data.departure_date}
Return: ${data.return_date}
Estimated Cost: $${data.total_cost}

Please review this request in the HRMS system.`,
        html: `
          <h2>Travel Request</h2>
          <p>A travel request has been submitted by <strong>${data.employee_name}</strong>.</p>
          <ul>
            <li><strong>From:</strong> ${data.from_location}</li>
            <li><strong>To:</strong> ${data.to_location}</li>
            <li><strong>Departure:</strong> ${data.departure_date}</li>
            <li><strong>Return:</strong> ${data.return_date}</li>
            <li><strong>Estimated Cost:</strong> $${data.total_cost}</li>
          </ul>
          <p>Please review this request in the HRMS system.</p>
        `
      };

    default:
      return {
        to: data.recipient,
        subject: 'HRMS Notification',
        text: 'You have a new notification in the HRMS system.',
        html: '<p>You have a new notification in the HRMS system.</p>'
      };
  }
}

async function sendEmail(smtpSettings: SMTPSettings, emailContent: any) {
  // This is a simplified email sending implementation
  // In a real environment, you would use a proper SMTP library
  
  const emailData = {
    from: smtpSettings.from_email,
    to: emailContent.to,
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html
  };

  // For now, we'll just log the email (in production, implement actual SMTP sending)
  console.log('Email would be sent:', emailData);
  
  return { messageId: 'simulated-' + Date.now() };
}