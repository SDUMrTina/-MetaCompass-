import csv, matplotlib, logging
matplotlib.use('Agg'); import matplotlib.pyplot as plt, numpy as np
logging.getLogger('matplotlib.font_manager').setLevel(logging.ERROR)
plt.rcParams.update({'font.family':['Liberation Sans'],'font.size':8.5,'axes.linewidth':0.7,
 'xtick.major.width':0.7,'ytick.major.width':0.7,'mathtext.fontset':'custom','mathtext.rm':'Liberation Sans',
 'mathtext.it':'Liberation Sans:italic'})
IDS=['c1_P_d2','c1_P_d8','c1_delta','c2_l','c2_delta','c2_delta2']
LAB={'c1_P_d2':'P, δ = 2 µm','c1_P_d8':'P, δ = 8 µm','c1_delta':'δ, P = 400 µm','c2_l':'l, no gap','c2_delta':'δ, one gap','c2_delta2':'δ$_2$, two gaps'}
COL={'c1_P_d2':'#1F4E79','c1_P_d8':'#4F81BD','c1_delta':'#7FB2E5','c2_l':'#C0504D','c2_delta':'#E08A2C','c2_delta2':'#F2C14E'}
MK={'c1_P_d2':'o','c1_P_d8':'s','c1_delta':'^','c2_l':'o','c2_delta':'s','c2_delta2':'^'}
nz=list(csv.DictReader(open('noise_results.csv'))); sp=list(csv.DictReader(open('sparse_results.csv')))
fig,(a,b)=plt.subplots(1,2,figsize=(6.5,2.7),gridspec_kw=dict(width_ratios=[1.15,1]))
fig.subplots_adjust(left=0.085,right=0.985,bottom=0.17,top=0.88,wspace=0.32)
lev=sorted(set(float(r['sigma_rel']) for r in nz))
x=np.array([0]+lev)*100
for i in IDS:
    y=[1]+[float(r['role_match']) for r in nz if r['sweep']==i]
    a.plot(x,np.array(y)*100,marker=MK[i],ms=3.5,lw=1,color=COL[i],label=LAB[i])
ov=[1]+[np.mean([float(r['role_match']) for r in nz if float(r['sigma_rel'])==l]) for l in lev]
a.plot(x,np.array(ov)*100,color='k',lw=1.8,ls='--',label='all sweeps')
a.set_xlabel('Noise level σ (% of maximum signal)'); a.set_ylabel('Role agreement (%)')
a.set_xlim(-0.1,5.2); a.set_ylim(-3,105)
a.legend(fontsize=7.5,frameon=False,loc='lower left',ncol=1,handlelength=2.2)
a.text(0.97,1.07,'(a)',transform=a.transAxes,fontweight='bold',ha='right',va='top',fontsize=9)
for s in ('top','right'): a.spines[s].set_visible(False); b.spines[s].set_visible(False)
w=0.36; xs=np.arange(len(IDS))
for k,(K,c) in enumerate([('3','#9DB9D5'),('4','#1F4E79')]):
    vals=[]; ns=[]
    for i in IDS:
        r=[r for r in sp if r['sweep']==i and r['K']==K and r['subset_type']=='all'][0]
        vals.append(float(r['role_match'])*100); ns.append(int(r['subsets']))
    bars=b.bar(xs+(k-0.5)*w,vals,w,color=c,label=f'K = {K}')
    for xx,v,n in zip(xs+(k-0.5)*w,vals,ns):
        b.text(xx,v+1.5,str(n),ha='center',va='bottom',fontsize=6.5,color='#333')
b.set_xticks(xs); b.set_xticklabels([LAB[i] for i in IDS],rotation=30,ha='right',fontsize=7.5)
b.set_ylabel('Role agreement (%)'); b.set_ylim(0,105); b.set_yticks([0,20,40,60,80,100])
b.legend(fontsize=7.5,frameon=False,loc='lower center',bbox_to_anchor=(0.55,1.0),ncol=2,borderaxespad=0.2)
b.text(-0.02,1.07,'(b)',transform=b.transAxes,fontweight='bold',ha='left',va='top',fontsize=9)
fig.subplots_adjust(bottom=0.27)
for e in ('png','pdf','svg'): fig.savefig(f'Fig6_robustness.{e}',dpi=600)
fig.savefig('fig6_prev.png',dpi=200); print('ok')
