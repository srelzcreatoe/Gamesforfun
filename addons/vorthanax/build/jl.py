import json,re,sys
def load(p):
    s=open(p,encoding='utf-8').read()
    # strip // and /* */ comments outside strings
    out=[];i=0;n=len(s);ins=False
    while i<n:
        ch=s[i]
        if ins:
            out.append(ch)
            if ch=='\\': out.append(s[i+1]); i+=2; continue
            if ch=='"': ins=False
            i+=1; continue
        if ch=='"': ins=True; out.append(ch); i+=1; continue
        if s.startswith('//',i):
            j=s.find('\n',i); i=n if j<0 else j; continue
        if s.startswith('/*',i):
            j=s.find('*/',i); i=n if j<0 else j+2; continue
        out.append(ch); i+=1
    t=''.join(out)
    t=re.sub(r',(\s*[}\]])',r'\1',t)
    return json.loads(t)
