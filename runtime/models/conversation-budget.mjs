// Bound rendered prompt tokens before inference. Never truncate the newest user turn.
export async function fitConversationBudget(tokenizer,messages,maxInputTokens){
 if(!Number.isSafeInteger(maxInputTokens)||maxInputTokens<1)throw Error('Invalid input token budget');
 if(typeof tokenizer!=='function'||typeof tokenizer.apply_chat_template!=='function')throw Error('CONSCIOS_CONTEXT_LIMIT: tokenizer unavailable; generation withheld');
 let selected=messages.slice(),omitted=0;
 while(true){
  const prompt=tokenizer.apply_chat_template(selected,{tokenize:false,add_generation_prompt:true});
  const encoded=await tokenizer(prompt,{add_special_tokens:false});
  const count=encoded?.input_ids?.size??encoded?.input_ids?.data?.length??encoded?.input_ids?.length;
  if(!Number.isSafeInteger(count)||count<1)throw Error('CONSCIOS_CONTEXT_LIMIT: token count unavailable; generation withheld');
  if(count<=maxInputTokens)return {messages:selected,inputTokens:count,omittedMessages:omitted,maxInputTokens};
  const i=selected.findIndex(m=>m.role!=='system');
  if(i<0||i+2>=selected.length||selected[i].role!=='user'||selected[i+1].role!=='assistant')throw Error('CONSCIOS_CONTEXT_LIMIT: latest message and required context exceed '+maxInputTokens+' tokens. Shorten the message; it has not been silently truncated.');
  selected.splice(i,2);omitted+=2;
 }
}
