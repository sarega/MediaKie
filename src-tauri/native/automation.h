#pragma once
#import <Foundation/Foundation.h>
#import <math.h>

// Control points are decoded when loading a mix. No Objective-C calls on the audio thread.
typedef struct { unsigned char kind; double x1,y1,x2,y2; } MKEasing;
static inline BOOL mkReadEasing(id value,MKEasing *out){
    *out=(MKEasing){0};
    if(!value||[value isEqual:@"Linear"])return YES;
    if([value isEqual:@"Ease In"])out->kind=1;
    else if([value isEqual:@"Ease Out"])out->kind=2;
    else if([value isEqual:@"Ease In-Out"])out->kind=3;
    else if([value isEqual:@"Hold"])out->kind=4;
    else if([value isKindOfClass:NSArray.class]&&[value count]==4){
        for(id n in value)if(![n isKindOfClass:NSNumber.class]||!isfinite([n doubleValue])||[n doubleValue]<0||[n doubleValue]>1)return NO;
        *out=(MKEasing){5,[value[0] doubleValue],[value[1] doubleValue],[value[2] doubleValue],[value[3] doubleValue]};
        if(out->x1>out->x2||out->y1>out->y2)return NO;
    }else return NO;
    return YES;
}
static inline double mkCubic(double t,double a,double b){
    double r=1-t;
    return t*(3*r*r*a+t*(3*r*b+t));
}
static inline double mkEase(MKEasing curve,double x){
    if(x<=0)return 0;if(x>=1)return 1;
    switch(curve.kind){
        case 1:return x*x;
        case 2:return x*(2-x);
        case 3:return x*x*(3-2*x);
        case 4:return 0;
        case 5:{
            double lo=0,hi=1;
            for(int i=0;i<25;i++){
                double mid=(lo+hi)*.5;
                if(mkCubic(mid,curve.x1,curve.x2)<x)lo=mid;else hi=mid;
            }
            return mkCubic((lo+hi)*.5,curve.y1,curve.y2);
        }
        default:return x;
    }
}
static inline double mkLane(NSDictionary *style,NSString *lane,double elapsed,double fallback){
    NSArray *keys=style[@"lanes"][lane];
    if(!keys.count)return fallback;
    NSUInteger lo=0,hi=keys.count-1;
    if(elapsed<=[keys[0][@"time"] doubleValue])return [keys[0][@"value"] doubleValue];
    if(elapsed+1e-9>=[keys[hi][@"time"] doubleValue])return [keys[hi][@"value"] doubleValue];
    while(hi-lo>1){
        NSUInteger mid=(lo+hi)/2;
        if(elapsed+1e-9<[keys[mid][@"time"] doubleValue])hi=mid;else lo=mid;
    }
    double a=[keys[lo][@"time"] doubleValue],b=[keys[hi][@"time"] doubleValue];
    MKEasing curve;
    if(!mkReadEasing(keys[lo][@"curve"],&curve)||b<=a)return fallback;
    double from=[keys[lo][@"value"] doubleValue],to=[keys[hi][@"value"] doubleValue];
    return from+(to-from)*mkEase(curve,(elapsed-a)/(b-a));
}
